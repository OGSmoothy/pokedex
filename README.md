# pokedex

Application web mobile pour scanner des cartes Pokémon, les classer par édition et suivre la valeur d'une collection.

Données : [TCGdex](https://tcgdex.dev), en français puis en anglais pour compléter. Prix indicatifs : Cardmarket (fiche principale, puis version sans tampon) ; à défaut TCGplayer en dollars, converti en euros avec le taux de la BCE ([Frankfurter](https://frankfurter.dev), sans clé). La carte indique alors la source.

Visuels : TCGdex, avec en dernier recours images.pokemontcg.io (service en fin de vie : l'API Pokémon TCG ferme le 1er mars 2027, ces images peuvent donc disparaître). La table `secours.js` se régénère avec `outils/visuels.py`.
La collection est enregistrée uniquement sur l'appareil.

Projet personnel non officiel, sans lien avec Nintendo ni The Pokémon Company.
