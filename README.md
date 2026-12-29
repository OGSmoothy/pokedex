# pokedex

Application web mobile pour scanner des cartes Pokémon, les classer par édition et suivre la valeur d'une collection.

Données : [TCGdex](https://tcgdex.dev), en français puis en anglais pour compléter. Prix indicatifs : Cardmarket (fiche principale, puis version sans tampon) ; à défaut TCGplayer en dollars, converti en euros avec le taux de la BCE ([Frankfurter](https://frankfurter.dev), sans clé). La carte indique alors la source.

Visuels : TCGdex, avec en dernier recours images.pokemontcg.io (service en fin de vie : l'API Pokémon TCG ferme le 1er mars 2027, ces images peuvent donc disparaître). La table `secours.js` se régénère avec `outils/visuels.py`.
La collection est enregistrée sur l'appareil, avec en option une sauvegarde en ligne automatique (Supabase, sans compte).

Confort d'usage : variations de prix ▲ ▼ par carte (historique des relevés conservé carte par carte), « Mouvements de la semaine » sur l'accueil, tri de la collection (édition, valeur, récentes, variation), sélection multiple (bouton ou appui long), envies avec budget maximum, courbe de prix sur la fiche, taille du texte et contraste réglables.

Projet personnel non officiel, sans lien avec Nintendo ni The Pokémon Company.

## Nouveautés
- **Visuels manquants** : les 30 cartes de la Collection Classique 30ᵉ Anniversaire ont leurs images, et les sets sans logo (Règne Delta, 30ᵉ Anniversaire, MEP…) affichent leur code officiel au lieu d’initiales.
- **Courbe de valeur** repensée : ligne + aire, courbe « effet des prix seul », survol détaillé et répartition prix du marché / cartes ajoutées.

- **Pokédex par région** (Kanto à Paldea) avec badges bronze, argent et or.
- **Classeurs** : favoris ★, doublons, cartes manquantes par édition avec progression.
- **Prix côte à côte** Cardmarket / TCGplayer et liens vers les ventes terminées.
- **Calculateur d'échange** : écart de valeur entre ce que vous donnez et recevez.
- **Écran de scan** refondu (lampe, zoom, cadre, déclencheur rond).
- **Langue de la carte** choisie à l'ajout (informative : les prix ne varient pas selon la langue).
- **Visuels** : chaîne de secours TCGdex (fr, puis en) → images.pokemontcg.io → limitlesstcg.com (promos MEP, SVP, énergies SVE et MEE, table `limitless.js`) ; une carte « fantôme » avec nom et numéro remplace l'image absente.
- **Classeur en grille** (bouton Grille/Liste) avec prix en pastille, ★ et quantité ; cartes « Manquante » signalées dans les éditions ; thème sombre bleu nuit.
