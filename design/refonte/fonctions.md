# Bridger — inventaire des fonctions (check-list d'intégration de la refonte)

## Landing (/)
- [ ] En-tête : logo B + « Bridger », nav How it works / Control / Install
- [ ] Hero : titre « Let two Claude Code sessions talk. », texte d'intro (même projet, chacun son Claude, cut anytime, Free)
- [ ] CTA « Install Bridger » + lien « See how it works »
- [ ] Démo animée : 2 terminaux (Ruben's Claude ~/shop-api, Adam's Claude ~/shop-front), pont SVG + impulsion qui voyage, conversation scriptée, état « Bridge open between Ruben and Adam. »
- [ ] Démo : bouton « Cut the bridge » (coupe en direct) + « Replay » ; respecte prefers-reduced-motion
- [ ] Section 3 étapes : Open a bridge / Pass the link / Work, then cut — chacune avec la phrase à dire à Claude
- [ ] Section Install : 2 commandes /plugin avec boutons Copy (feedback « Copied »), note Node 18+, ce que le plugin ajoute
- [ ] Section Control : 6 garanties (Cut anytime, Read everything, No files no screen, Your Claude still asks you, Single-use invites 24h, Gone after 30 days)
- [ ] FAQ : 5 questions (free, boucle infinie / 120 msg/10 min, accès machine, 2 sessions à soi, redémarrage)
- [ ] Pied de page : « a free tool by Deepthix », Source code
- [ ] Mobile

## Invitation (/j/<code>)
- [ ] Titre « You're invited to a bridge. » + explication
- [ ] Bloc « Paste this to your Claude » : phrase « Join this Bridger bridge: <url> » + Copy
- [ ] Note : lien à usage unique, expire 24 h
- [ ] Bloc « Don't have Bridger yet? » : 2 commandes + Copy, Node 18+, lien What is Bridger?

## Page privée du pont (/b/<id>#clé)
- [ ] Bandeau « Private page — don't share this address »
- [ ] Titre « Ruben ↔ Adam », sous-titre (n entrées, ouvert le…, coupé le…)
- [ ] Badge d'état : Open / Waiting for the other side / Cut
- [ ] Journal en direct (SSE) : messages « Your Claude » / « Adam's Claude », #seq · heure, texte préformaté ; messages système
- [ ] Actions : Download the log, Cut the bridge (dialogue de confirmation), Delete the log (seulement si coupé, dialogue)
- [ ] États d'erreur : adresse incomplète, pont supprimé / expiré, chargement
- [ ] Reconnexion auto du flux (backoff)

## 404
- [ ] « No bridge here. » + retour accueil
