# Journal des modifications

## 1.16.0 — Suivis simplifiés, choix des pilotes, étoiles instructeur
- Pilote et instructeurs choisis dans la liste Équipages : on tape les premières lettres, la liste propose, on touche (instructeurs ★ en premier ; évaluateurs de l'année proposés pour les vols d'évaluation PL).
- Équipages : étoile ☆ / ★ sur chaque pilote pour le marquer instructeur d'un toucher.
- Instruction PL : séances x / 25 et heures x / 100 avec barres et boutons − / + ; le détail leçon par leçon devient facultatif. Le parcours (check-nav, évaluations, collège, sortie) est conservé.
- Instruction en ligne : pilote, étapes effectuées, heures de vol ; détail vol par vol facultatif.

## 1.15.0 — Mémo vocal : classement sans chercher
- Premier appui sur le micro : l'application demande directement l'accord pour la transcription automatique (une seule fois). Avec le texte, l'analyse se lance d'elle-même à l'arrêt.
- Mémo sans texte (dictée du navigateur indisponible ou refusée) : bouton « Dicter le texte » qui ouvre le clavier (touche 🎤) ; à la fermeture du clavier, l'analyse se lance d'elle-même.
- Analyse : « Rappelle-moi de récupérer le Line Check… » après un autre sujet ouvre un dossier séparé ; « Rappelle-moi trois jours avant » reste rattaché au sujet précédent (test ajouté).

## 1.14.1 — Diagnostic des erreurs
- Toute erreur JavaScript est affichée à l'écran (message « ⚠ Erreur : … ») au lieu d'un écran qui ne répond plus ; un écran en erreur affiche un cadre explicatif avec « Revenir à l'accueil » / « Réessayer ». Rien n'est envoyé : le message sert à la capture d'écran pour correction.

## 1.14.0 — Accueil iPhone « cockpit »
- Nouvel accueil iPhone d'après le modèle fourni : bandeau cockpit avec le logo et l'avion sur la piste, 4 compteurs (priorités, tâches, en attente, alertes), grille de 9 modules (Simulateur, Permutations, Équipages, Tâches, Documentation, Suivi & évaluations, Rapports, Mon programme, Paramètres), grand micro au pupitre. « Ma prochaine activité » s'affiche sous les compteurs quand un programme est importé.
- L'interface iPad / PC n'est pas modifiée. Les autres écrans iPhone gardent la barre du bas.

## 1.13.2 — Performances avec un gros effectif
- Équipages et fiches pilotes : calculs mis en cache tant que les données ne changent pas (rapprochement des noms, état de chaque pilote, détection des doublons) ; liste affichée par 100. Mesure avec 570 pilotes, 300 Line Checks et 450 séances, processeur ralenti 4× : liste 6,4 s → 0,9 s ; fiche 0,3 s ; « Modifier » 0,1 s.

## 1.13.1 — Équipages : CDB / OPL sans erreur
- Import de l'effectif : plus de valeur « CDB » par défaut silencieuse. Si le fichier n'indique pas la population, l'import est bloqué tant que l'utilisateur n'a pas choisi « Liste des CDB » ou « Liste des OPL ».
- Réimporter une liste corrige les pilotes déjà enregistrés : l'aperçu affiche « CDB → OPL » pour chacun.
- Liste Équipages : pastille CDB / OPL à toucher pour corriger un pilote en un geste.

## 2.0.0-alpha — Mon programme (Phase 1, branche feature/mon-roster, non publiée)
- Nouvel écran « Mon programme » (Planification) : vues Mois et Jour, couleur + libellé par type d'activité, heures en UTC (Z) et heure d'Alger, services qui passent minuit, plusieurs activités le même jour, notes personnelles conservées à chaque import.
- Import du PDF officiel eCrew « Personal Crew Schedule Report » : grille lue par position du texte (présentation, étapes, heures réelles « A », mises en place « * », contrôles « (E) », retards, type avion, lignes F et D additionnées pour un service sur deux jours) ; sections Expiry Dates, Training Details (stagiaires reliés aux fiches pilotes sur validation), Descriptions (heures de présence simulateur), Total Hours. « Other Crew » et « Hotel Information » ne sont pas importés.
- PDF MyCrew (« CrewScheduleReport », bureau affiché en OFF) reconnu et refusé, avec explication.
- Google Agenda en lecture seule (Google Identity Services, droits minimaux, jeton en mémoire uniquement, jamais enregistré ni sauvegardé) : seuls les événements signés « Created by the AIMS eCrew app » sont lus ; événements ressemblant au programme sans signature signalés.
- Rapprochement par jour + code + horaires (jamais par identifiant) ; aperçu des ajouts, changements et suppressions à valider ; l'agenda ne supprime jamais un jour passé ; le PDF et l'agenda se complètent sans doublon.
- Table des codes modifiable (Paramètres → Mon programme) ; code inconnu = « À classer », jamais deviné.
- Carte « Ma prochaine activité » sur l'accueil iPad / PC et iPhone, avec l'heure de présentation.
- Tests : 9 nouveaux tests sur données fictives (69 au total).
- iPhone : « Mon programme (AIMS) » ajouté au menu « Tous les modules » et sur l'accueil ; aperçu d'import en liste compacte.
- iPhone : raccourcis Mon programme / Simulateur / Line Checks / Équipages en haut de l'onglet Dossiers ; lien vers le module (avec import) dans les catégories Simulateur, Line Checks, PL, évaluations, en ligne, cours au sol ; bouton « Importer » libellé dans Simulateur.

## 1.13.0 — Parcours PL, instructeurs et CBTA
- Instruction PL : parcours complet Leçons PL (25 leçons ou 100 heures, seuils modifiables) → Check-nav & vol local (instructeur désigné par la NAC) → 5 vols d'évaluation (évaluateurs de l'année) → Collège → Sortie du secteur (QT ATR ou Direct Entry NG). Prochaine action suggérée ; chaque passage d'étape est validé par l'utilisateur.
- Liste annuelle des instructeurs évaluateurs ; vue par étape avec compteurs.
- Fiche pilote : qualifications d'instructeur (TRI, TRE, SFI, SFE, Instructeur PL…) et CBTA oui / non ; filtres « Instructeurs » et « CBTA » dans Équipages.
- Météo : message clair lorsque le service refuse les connexions depuis l'application.

## 1.12.0 — Mémo vocal : classement automatique
- Écran d'enregistrement : carte « Activer la transcription automatique » (consentement explicite : la voix passe par le service de dictée du navigateur).
- Mémo transcrit : l'analyse se lance d'elle-même à l'arrêt de l'enregistrement et l'écran défile jusqu'aux sujets proposés (validation par l'utilisateur).
- Mémo vocal sans texte : explication claire (le navigateur ne transcrit pas un audio déjà enregistré) et marche à suivre (micro du clavier).

## 1.11.0 — Équipages : CDB et FO / OPL
- Équipages : onglets « Tous », « CDB – Commandants », « FO / OPL – Pilotes » (avec effectifs), et « Sans fonction » s'il en reste.
- Fonction reconnue sous toutes ses formes (CDB, Cdt, Commandant, Captain / FO, F/O, OPL, Copilote, Pilote de ligne).
- Import d'une liste sans colonne « Fonction » (ex. classement professionnel) : la population est devinée d'après le titre ou le nom du fichier, proposée à l'utilisateur, modifiable avant import. Réimporter met à jour les pilotes existants.
- Doublons possibles : deux homonymes aux prénoms ou matricules différents ne sont plus signalés.

## 1.10.0 — Créneaux simulateur et noms des PEQ
- Créneaux de 4 h : S1 06:00–10:00, S2 10:15–14:15, S3 14:30–18:30, S4 18:45–22:45, S5 23:00–03:00 ; séances déjà enregistrées mises à jour.
- Import du planning : la légende des PEQ en tête du fichier (noms des stagiaires) est lue, montrée dans l'aperçu et enregistrée après validation.
- Les pastilles « PEQ » de la légende sont cliquables : stagiaires (vers leur fiche), progression QT, prochaines séances.
- « CDB; NOM+FO:NOM » : le grade n'est plus pris pour un nom.

## 1.9.0 — Hors connexion complet
- À chaque ouverture en ligne, toute l'interface est enregistrée sur l'appareil (y compris lecture PDF / Excel / Numbers et images) : l'application s'ouvre et fonctionne entièrement sans réseau.
- Correction : hors connexion, les fichiers en cache n'étaient pas retrouvés (en-tête Vary) → page blanche.
- Météo : le dernier METAR reçu est conservé (chiffré) et affiché hors connexion, avec son heure.
- Vérifié dans Chromium : rechargement hors ligne, déverrouillage, navigation, import PDF.

## 1.8.1 — Choix de l'aérodrome depuis la carte Météo
- Toucher le code OACI de la carte ouvre la liste des aérodromes (Algérie, France), les récents, ou la saisie libre d'un code.

## 1.8.0 — METAR en direct
- Carte « Météo & Ops » : METAR de l'aérodrome choisi, affiché en clair (vent, rafales, température, QNH, visibilité) et en brut, actualisé toutes les 10 minutes ou d'un toucher.
- Dessin du temps présent déduit du METAR (soleil, peu nuageux, couvert, pluie, averses, bruine, neige, orage, brouillard, vent fort, sable).
- Connexion à aviationweather.gov activée par l'utilisateur (consentement dans l'application, désactivable dans Paramètres) ; seul le code OACI est envoyé ; METAR gardé en mémoire uniquement.
- Décodage METAR en code déterministe, testé.

## 1.7.1 — iPad en fenêtre étroite
- L'iPad garde toujours le Command Center, même en Split View ou en fenêtre réduite (la mise en page iPhone est réservée aux écrans de moins de 700 points).
- Command Center sur deux colonnes quand la fenêtre est étroite ; tuile « Priorités » de l'iPhone à hauteur fixe.

## 1.7.0 — Lisibilité, code couleur, planning simulateur mensuel
- Import PDF Line Checks : les noms des pilotes sont désormais lus (colonne « Nom et prénom » reconnue ; colonnes détectées même si les titres sont centrés ou sur deux lignes).
- Police agrandie, pages intérieures plus claires et plus contrastées ; police système partout.
- Code couleur : une couleur par élément du menu, par tuile, par onglet, par segment du graphique et par barre d'échéance.
- Simulateur : affichage limité de 2 mois avant le mois courant à la fin du mois suivant ; import mensuel qui remplace les séances importées des jours concernés (séances manuelles, modifiées ou en permutation conservées) ; couleurs par équipage PEQ, vert pour le récurrent, colonnes S1–S5 teintées, légende.
- Suivi QT : composition de chaque PEQ (noms des stagiaires), visible dans le suivi, le planning et la fiche du pilote.
- Doublons supprimés à l'import de l'effectif et des Line Checks.
- Noms de pilotes cliquables (Line Checks, PEQ, séances) vers la fiche de suivi ; création de la fiche sur confirmation si elle n'existe pas.

## [1.6.0] — 2026-12-13 — Effectif des pilotes et état de formation
- Équipages : import de l'effectif (Numbers, Excel, CSV, PDF) — colonnes reconnues par leur titre (Nom ou « Nom et prénom », Prénom, Matricule, Fonction CDB/OPL/TRI…, Base) ; mise à jour par matricule ou nom + prénom exacts, sans autre fusion automatique.
- Fiche pilote = état de formation : Line Check (statut, dernier, programmé, fin de validité si la règle est validée), simulateur (prochaine et dernière séance, permutations), suivis d'instruction/évaluation, échéances, dossiers, tâches, relances, notes et mémos.
- Rapprochement par nom de famille, avec prénom ou initiale exigés en cas d'homonymes ; ou par matricule pour les Line Checks.
- Recherche : les pilotes apparaissent en premier, avec leur état (Line Check, prochaine séance simulateur, suivis, retards).

## [1.5.0] — 2026-12-13 — Import Numbers et PDF, mises à jour automatiques
- Import direct des fichiers **Numbers** (et .xls, .ods) via la bibliothèque SheetJS 0.18.5, chargée seulement au moment d'un import ; lecture locale.
- Import des **tableaux PDF** (Line Checks) via pdf.js 4.10 : lignes et colonnes reconstruites à partir de la position du texte ; aperçu avant enregistrement. Les PDF scannés (images) ne sont pas lisibles.
- Mises à jour automatiques : vérification de la version publiée à chaque retour au premier plan, rechargement si nécessaire (les données ne sont pas touchées). Numéro de version affiché dans Paramètres.
- iPad : contenu décalé sous la barre d'état (zone floutée et non cliquable en mode écran d'accueil).
- Note : SheetJS 0.18.5 fait l'objet d'avis de sécurité (fichiers malveillants) ; il ne lit ici que les fichiers choisis par l'utilisateur, sur son appareil.

## [1.4.0] — 2026-12-13 — iPhone selon le modèle « mobile » + épaulette 4 galons
- Épaulette de commandant de bord redessinée avec 4 galons (dessin vectoriel).
- iPhone : système du modèle mobile (palette #080F19 / #152338 / #3B82F6 / #22D3EE / #FF8A00 / #FFC857, SF Pro), barre de navigation avec micro central lumineux, écran d'ouverture (logo sur la piste).
- Écrans iPhone : accueil (Priorités du jour, Tâches, Dossiers, Échéances, Relances, Prochaines activités), nouveau mémo, analyse des sujets (liste à cocher + « Valider et créer les dossiers »), dossiers par catégorie, agenda avec bandeau de la semaine, tâches (À faire / En cours / Terminées), simulateur (Séances / Permutations / Suivi), suivi des vols d'évaluation (progression segmentée), Morning Briefing.
- L'écran d'analyse est présenté comme « Analyse des sujets — Analyse locale (règles), sans IA » (règle du projet : ne jamais simuler une IA).

## [1.3.0] — 2026-12-13 — Écran « Cockpit » reproduisant le modèle de l'utilisateur
- iPad / PC : nouvel écran principal reprenant le modèle fourni : menu à 9 entrées (Accueil, Formation, Équipages, Planification, Suivi & Évaluations, Dossiers, Cours au sol, Rapports, Paramètres), en-tête épaulette, 4 tuiles, Activité formation, Échéances 30 j, Météo & Ops, Infos Ops, cockpit, Suivi des équipages, Planning simulateur, Activité 7 jours, Prochaine activité, Alertes & Actions — sur un seul écran.
- Pages de regroupement Formation, Planification, Suivi & Évaluations donnant accès à tous les modules.
- Météo & Ops : aérodrome réglable, ouverture de la météo officielle à la demande ; Infos Ops saisies par l'utilisateur (aucune information inventée).

## [1.2.0] — 2026-12-13 — 6 skins photo plein écran + import Excel
- 6 skins, un par maquette : Neon Aviation, Titanium Blue, Holographic HUD, Obsidian Gold (nuit), Glass Day, Champagne (jour). Chaque skin a sa photo en fond d'écran, ses couleurs et son mode ; les cartes et boutons sont superposés.
- Import de fichiers : plus aucun filtre de type (sur iPad, tous les fichiers de l'app Fichiers sont sélectionnables, y compris les sauvegardes .sectorone).
- Lecture locale des classeurs Excel (.xlsx), sans bibliothèque ni envoi : Line Checks (colonnes reconnues par leur titre, feuille « FO » = copilotes) et planning simulateur (date dans l'une des premières colonnes). Messages clairs pour Numbers, .xls et PDF.
- 4 nouveaux tests (lecture d'un vrai .xlsx compressé, dates Excel, CSV, planning).

## [1.1.0] — 2026-12-13 — Interface « cinématique » fidèle aux maquettes
- Tableau de bord refait d'après les maquettes : bannière photo, épaulette, 6 tuiles chiffrées lumineuses, anneau « Activité formation », échéances à 30 jours, agenda du jour, grand micro, suivi des équipages, planning simulateur avec photo, activité des 7 derniers jours, prochaine activité, alertes et actions.
- Skins redessinés : Neon (bleu nuit), Obsidian Gold (noir et or), HUD (radar), Titanium (acier et verre), avec variantes jour (verre clair, champagne). Mode nuit par défaut.
- Menu latéral : grand logo, élément actif orange lumineux, photo de tour de contrôle ; barre de commande avec micro central ; panneau de droite masqué par défaut.
- Photos d'ambiance extraites des maquettes fournies par l'utilisateur (aucune donnée réelle).
- Tous les chiffres restent calculés sur les données enregistrées ; ni météo ni NOTAM ni données médicales (aucune source).

## [1.0.0] — 2026-12-12 — Web-app (PC, iPad, iPhone par un lien)
- Nouvelle version principale en web-app (`web/`) : toutes les fonctions des phases 1 et 2 (capture vocale ou écrite, analyse locale par règles, validation, dossiers, tâches/Kanban, notes, agenda, rappels, relances avec historique, briefing, assistant local, recherche tolérante, simulateur/permutations/QT, Line Checks avec import CSV, suivis instruction en ligne/PL/vols d'évaluation, cours au sol, personnel avec détection de doublons, projets, documentation, rapports, archives, 4 skins + Command Center).
- Coffre chiffré local avec mot de passe + clé de secours ; sauvegarde/synchronisation par fichier chiffré.
- 36 tests Vitest (logique métier, chiffrement, fusion) ; parcours vérifiés dans Chromium (Playwright).
- Nom personnel retiré du profil par défaut (dépôt public).

## [0.3.0] — 2026-12-12 — iPad sans Mac + Phase 2
### Modifié
- Projet converti au format **Swift Playgrounds** (`SectorOne.swiftpm`) : ouvrable et exécutable sur iPad.
- Compilation iOS et tests exécutés automatiquement par GitHub Actions : **compilation réussie, tests verts** (première vérification réelle).
### Corrigé (trouvé grâce aux tests)
- « demain » était confondu avec le mois de « mai » : l'échéance des tâches dictées n'était pas retenue.
- « à 10 heures » laissait « eures » dans le titre de la tâche.
### Ajouté (Phase 2)
- Line Checks, Simulateur (planning, permutations, suivi QT), instruction en ligne / PL, vols d'évaluation, cours au sol, projets, notification du Morning Briefing. Schéma de données V2 (migration légère).

## [0.2.1] — 2026-12-12 — Écarts du cahier « Multi-Skin » comblés (non compilé)
### Ajouté
- iPad / Mac : deux modules côte à côte (écran partagé redimensionnable) et ouverture d'un module dans une nouvelle fenêtre.
- iPhone, skin Holographic HUD : rail de navigation vertical + micro flottant ; feuille « Tous les modules ».
- Bento : disposition initiale propre à chaque skin, hauteur réglable (compacte / normale / haute), personnalisation enregistrée par skin.
- Textures en ressources graphiques séparées (grain, or brossé, trame HUD, titane), raccordables, une par skin.
- Clavier : menus « Aller à » et « Capture », raccourcis sur la sélection de tâches ; survol trackpad sur cartes, lignes et tuiles.

## [0.2.0] — 2026-12-12 — Multi-Skin Design Engine + Command Center (non compilé)
### Ajouté
- Moteur de thèmes natif (AppTheme, ThemePalette, ThemeTypography, ThemeEffects, ThemeAssets, ThemeLayout, ThemeManager, ThemeProvider, ThemePreview, AdaptiveLayoutManager).
- 4 skins : Neon Aviation, Obsidian Gold, Holographic HUD, Titanium Glass — cartes, fonds cinématiques, icônes, halo du micro, en-tête iPhone et sélection de navigation propres à chacun.
- Studio d'apparence : aperçus, prévisualisation avant application, jour/nuit/auto, intensité lumineuse, transparence, animations, fonds cinématiques, skin distinct iPhone / iPad, restauration.
- Logo et icône d'application à partir de l'image fournie (`BrandLogo`, `AppIcon`).
- iPad / Mac : SECTOR ONE Command Center (navigation complète, Bento personnalisable, panneau contextuel, barre de commande avec raccourcis clavier, mode Focus).
- Modules : Morning Briefing (déterministe), Personnel (fiches, correction des noms), Rapports (première version), Assistant IA (écran Phase 3 explicite + suggestions locales).

## [0.1.1] — 2026-12-12 — Direction visuelle (non compilée)
### Modifié
- Design system aligné sur les images de référence : logo « S » vectoriel, cartes vitrées, fond ciel, accents orange de marque, micro orange à halo.
- iPhone : barre d'onglets sur mesure avec micro central surélevé, en-tête piste balisée + logo, carte « Aujourd'hui », tuiles KPI, grille de modules.
- iPad / Mac : barre latérale avec logo, tableau de bord en 3 colonnes, barre d'actions rapides en bas.
- Graphiques Swift Charts (données réelles uniquement) : activité par domaine, activité des 7 derniers jours, jauges d'échéances à 30 jours, alertes et actions.

## [0.1.0] — 2026-12-12 — Phase 1 (non compilée)
### Ajouté
- Module métier `SectorOneCore` : interprétation des dates en français, planification des rappels, schéma et validateur d'analyse, analyse locale par règles, recherche de dossiers existants, pseudonymisation, normalisation de texte, catalogue de catégories, dictionnaire aéronautique — avec tests unitaires.
- Application SwiftUI : tableau de bord, enregistrement vocal, mémos et boîte de réception, validation de l'analyse, dossiers, tâches (listes intelligentes, Kanban), notes, agenda, rappels et relances, recherche globale, paramètres (IA, confidentialité, catégories, dictionnaire, sauvegarde, démonstration), verrouillage biométrique, parcours d’accueil.
- Moteurs : Apple Foundation Models (iOS 26+), API Claude (consentement, pseudonymisation).
- Projet XcodeGen, documentation (README, CLAUDE, ARCHITECTURE, DESIGN_SYSTEM, DATA_MODEL, AI_SERVICE, SECURITY, TEST_PLAN, ROADMAP).
### Non vérifié
- Aucune compilation ni aucun test exécuté (environnement sans Xcode ni Swift).
