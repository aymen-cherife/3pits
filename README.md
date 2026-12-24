# 3pits

L'application web interne de GBD pour ses deux marques, TheDate et TAMZ : commandes, tournées, dépôt-vente, stock, factures, paiements, achats, et Jarvis, l'assistant qui fait les choses.

## Lancer

```bash
npm install
npm run dev        # http://localhost:3000
```

Rien d'autre à installer : sans `DATABASE_URL`, une base Postgres embarquée se crée dans `.data/`. La démo se remplit toute seule. On entre en touchant un profil :

| Profil | Rôle | Ce qu'il voit |
| --- | --- | --- |
| Slim | Manager | Topo, calendrier, clients, stock, achats, argent, GBD |
| Sami (TheDate), Walid (TAMZ) | Livreur | Sa route et son van, rien d'autre |
| Leïla | Comptable | Le mois, factures, paiements, achats, export Excel |

```bash
npm test           # règles métier
npm run typecheck
npm run build && npm start
```

## Ouvrir sur un téléphone, même Wi-Fi

```bash
npm run build
npm start
```

Trouver l'adresse IP du PC (`ipconfig` sous Windows, `ipconfig getifaddr en0` sur Mac, `hostname -I` sous Linux), puis ouvrir `http://ADRESSE-IP:3000` sur le téléphone. Si rien ne s'ouvre, autoriser Node.js dans le pare-feu du PC, réseau privé.

Par cette adresse, tout marche sauf ce que les navigateurs réservent au `https` : le micro, la position de Sami et la réouverture de l'app sans réseau. Toute personne sur ce Wi-Fi peut aussi l'ouvrir.

## Le calendrier

Un calendrier de tournées, pas d'heures. **Aujourd'hui** montre la route du livreur dans l'ordre, avec ce qu'il dépose à chaque arrêt et ce qu'il doit charger. **Semaine** met un jour par colonne et une carte par livraison. **Mois** colore les jours selon leur charge. **À fournir** dit ce qu'il faut fabriquer pour tenir les commandes.

On glisse une carte entre deux autres pour changer l'ordre, ou vers un autre jour, à la souris ou au doigt (appui long). Un clic sur une carte change les quantités ou la date sans quitter la page. La feuille de tournée et la feuille d'atelier s'impriment d'ici. Raccourcis sur PC : `j` `s` `m` `f` pour changer de vue, `a` pour aujourd'hui, flèches pour avancer, `Ctrl K` pour chercher ou agir.

La carte des arrêts charge ses fonds depuis OpenStreetMap : il faut du réseau, et un autre fournisseur de cartes si l'usage devient important.

## Stock, achats, argent

- **Stock** : un seul bouton, `+`, pour ce qui vient d'être fabriqué. Recompter ou déclarer une perte est rare, donc un cran plus loin (« Corriger le compte »). Les livraisons retirent toutes seules.
- **Achats et dépenses** : ce qu'il faut aller chercher, ce qui va manquer, puis tout ce qui est sorti (matières et frais), avec ce qui reste à payer et les factures absentes. Sur téléphone : Argent, puis « Ça sort ».
- **Un client a payé** : la facture dit ce que le client doit, le paiement note l'argent reçu. Le manager et la comptable peuvent le faire ; le livreur le fait seulement chez le client, pendant l'arrêt. L'argent en espèces reste noté « sur lui » jusqu'à la remise au bureau, que seul le manager confirme.

## Jarvis et les e-mails

Les deux se règlent dans l'application, avec le profil manager : **Réglages > Développeur**.

- **Clé Gemini** : à créer sur Google AI Studio, puis à coller. Elle est chiffrée sur le serveur et ne revient jamais dans le navigateur. Le modèle se choisit au même endroit.
- **E-mails** : un serveur SMTP. Avec Gmail, `smtp.gmail.com`, port 465, et un mot de passe d'application.

Avant de coller une clé sur une version en ligne, mets un code à chaque profil (**Réglages > Équipe**). Sinon, toute personne qui a le lien peut s'en servir.

## Mettre en ligne (Vercel + Neon)

1. Créer une base sur Neon et copier l'adresse « pooled ».
2. Importer ce dépôt dans Vercel.
3. Ajouter les variables :

| Variable | Valeur |
| --- | --- |
| `DATABASE_URL` | l'adresse Neon |
| `APP_SECRET` | une longue chaîne aléatoire (`openssl rand -hex 32`). La changer déconnecte tout le monde et oblige à recoller la clé Gemini |
| `SEED` | `demo` ou `vide` |
| `ADMIN_CODE` | le code du premier manager, seulement avec `SEED=vide` |

Les tables se créent au premier passage. `SEED` ne compte qu'au premier remplissage d'une base : pour passer de la démo au réel, utiliser une base neuve avec `SEED=vide`.

Le micro demande une adresse en `https` (ou `localhost`).

## Imprimer sans fenêtre

« Imprimer » ouvre directement l'impression du navigateur, sans télécharger de PDF. Pour que la feuille sorte sans aucune fenêtre, lancer Chrome sur le poste avec `--kiosk-printing` et l'imprimante voulue par défaut.

## Ce qui est inventé dans la démo

- Vrai : les noms, prix et photos des produits repris de thedate.tn.
- Inventé : les produits « Pot … », les recettes et leurs coûts, tout le catalogue TAMZ, tous les clients, quantités, ventes, factures et achats, l'identité légale et les matricules fiscaux.

À vérifier avec le comptable avant un usage réel : timbre fiscal (1 DT), TVA (19 %), mentions des factures, et le document de transport préparé au chargement du van.

## Comment c'est fait

- **Une seule porte d'écriture.** Chaque geste est une action validée de `src/domain/actions.ts`. Les écrans, Jarvis et les imports passent par les mêmes règles.
- **Rien ne s'écrase.** Les actions s'ajoutent à un journal, l'état s'en déduit, et « Annuler » rejoue sans l'action. Une facture émise ne s'annule pas : on fait un avoir.
- **Le serveur trie par rôle.** `src/domain/project.ts` décide ce que chaque téléphone reçoit : Sami ne reçoit ni coûts ni factures.
- **Hors ligne.** Les gestes de Sami partent dans une file locale et s'envoient au retour du réseau, une seule fois chacun.
- **Argent en millimes entiers**, jamais en décimales.

```
src/domain   règles, calculs, données de démo (sans écran ni base)
src/server   base, sessions, PDF, e-mails, Jarvis
src/ui       écrans, par rôle
tests        règles métier
```
