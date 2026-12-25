"""
Exporte un extrait public des contenus de Réussite Concours vers le site agentique.

    python exporter_contenu.py --stats              # compte seulement, n'écrit rien
    python exporter_contenu.py --out ../site/data   # écrit les fichiers JSON

Règles d'export :
- seules les questions à une bonne réponse (`reponse`) sont publiées ; la banque
  `pharmacie` (QCM ECN importés de documents fournis par une équipe) est exclue ;
- les questions génériques de remplissage, reconnaissables à leur suffixe
  « (Thème, item N) », sont exclues : elles ne portent pas sur le thème annoncé ;
- au plus MAX_PAR_THEME questions par thème, tirées avec une graine fixe
  (export reproductible), pour garder un site léger ;
- aucun compte, abonnement, paiement ni donnée personnelle : seul `contenu/` est lu.
"""

from __future__ import annotations

import argparse
import json
import random
import re
from collections import defaultdict
from pathlib import Path

CONTENU = Path(r"D:\liac\projet 27 concours\contenu")
MATIERES_EXCLUES = {"pharmacie"}
MAX_PAR_THEME = 120
MAX_FICHES_PAR_THEME = 60
GRAINE = 20270111
REMPLISSAGE = re.compile(r"\(\s*[^()]*,\s*item\s+\d+\s*\)\s*$")


def lire_json(path: Path) -> dict:
    with path.open(encoding="utf-8") as f:
        return json.load(f)


def charger_taxonomie() -> dict[str, dict]:
    tax = lire_json(CONTENU / "taxonomie.json")
    return {m["slug"]: m for m in tax["matieres"]}


def collecter_questions() -> dict[tuple[str, str], list[dict]]:
    par_theme: dict[tuple[str, str], list[dict]] = defaultdict(list)
    vus: set[tuple[str, str]] = set()
    for fichier in sorted((CONTENU / "questions").rglob("*.json")):
        data = lire_json(fichier)
        matiere, theme = data.get("matiere"), data.get("theme")
        if not matiere or not theme or matiere in MATIERES_EXCLUES:
            continue
        for q in data.get("questions", []):
            if "reponse" not in q or len(q.get("choix", [])) != 4:
                continue
            if REMPLISSAGE.search(q["enonce"]):
                continue
            cle = (matiere, q["enonce"].strip())
            if cle in vus:
                continue
            vus.add(cle)
            par_theme[(matiere, theme)].append(
                {
                    "enonce": q["enonce"],
                    "choix": q["choix"],
                    "reponse": q["reponse"],
                    "explication": q.get("explication", ""),
                    "niveau": q.get("niveau"),
                    "difficulte": q.get("difficulte"),
                }
            )
    return par_theme


def collecter_fiches() -> dict[tuple[str, str], list[dict]]:
    par_theme: dict[tuple[str, str], list[dict]] = defaultdict(list)
    dossier = CONTENU / "fiches"
    if not dossier.exists():
        return par_theme
    for fichier in sorted(dossier.rglob("*.json")):
        data = lire_json(fichier)
        matiere, theme = data.get("matiere"), data.get("theme")
        if not matiere or not theme or matiere in MATIERES_EXCLUES:
            continue
        for f in data.get("fiches", []):
            par_theme[(matiere, theme)].append({"question": f["question"], "reponse": f["reponse"]})
    return par_theme


def resumer_concours() -> list[dict]:
    """Catalogue allégé : ce dont l'agent a besoin pour orienter un candidat."""
    data = lire_json(CONTENU / "concours.json")
    garder = ("slug", "intitule", "famille", "domaine", "niveau", "diplome_requis", "organisateur")
    return [{k: c.get(k) for k in garder} for c in data["concours"]]


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", type=Path)
    parser.add_argument("--stats", action="store_true")
    args = parser.parse_args()

    taxonomie = charger_taxonomie()
    questions = collecter_questions()
    fiches = collecter_fiches()
    total = sum(len(v) for v in questions.values())
    print(f"Questions uniques publiables : {total} dans {len(questions)} thèmes")
    print(f"Fiches : {sum(len(v) for v in fiches.values())}")
    if args.stats or not args.out:
        return

    rng = random.Random(GRAINE)
    out: Path = args.out
    out.mkdir(parents=True, exist_ok=True)
    index: dict[str, dict] = {}
    publiees = 0
    for (matiere, theme), qs in sorted(questions.items()):
        extrait = qs if len(qs) <= MAX_PAR_THEME else rng.sample(qs, MAX_PAR_THEME)
        fiches_theme = fiches.get((matiere, theme), [])[:MAX_FICHES_PAR_THEME]
        chemin = out / "qcm" / matiere / f"{theme}.json"
        chemin.parent.mkdir(parents=True, exist_ok=True)
        chemin.write_text(
            json.dumps({"matiere": matiere, "theme": theme, "questions": extrait, "fiches": fiches_theme},
                       ensure_ascii=False, separators=(",", ":")),
            encoding="utf-8",
        )
        publiees += len(extrait)
        info = taxonomie.get(matiere, {})
        noms_themes = {t["slug"]: t["nom"] for t in info.get("themes", [])}
        entree = index.setdefault(matiere, {"nom": info.get("nom", matiere), "themes": {}})
        entree["themes"][theme] = {"nom": noms_themes.get(theme, theme), "questions": len(extrait),
                                   "fichier": f"qcm/{matiere}/{theme}.json"}

    (out / "index.json").write_text(
        json.dumps({"matieres": index, "total_publie": publiees, "total_banque": total,
                    "avertissement": "Contenus de préparation rédigés pour la plateforme Réussite Concours. "
                                     "Ce ne sont pas des annales officielles."},
                   ensure_ascii=False, indent=1),
        encoding="utf-8",
    )
    (out / "concours.json").write_text(
        json.dumps(resumer_concours(), ensure_ascii=False, separators=(",", ":")), encoding="utf-8"
    )
    taille = sum(p.stat().st_size for p in out.rglob("*.json"))
    print(f"Publié : {publiees} questions, {len(questions)} fichiers, {taille / 1e6:.1f} Mo au total")


if __name__ == "__main__":
    main()
