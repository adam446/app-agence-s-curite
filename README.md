# Sécurité Terrain

Application web Dockerisée pour enregistrer les incidents, rondes, accès et observations d'agents de sécurité.

## Démarrage

```bash
docker compose up --build
```

Puis ouvrir :

- Frontend : http://localhost:5174
- Courriels de développement (Mailpit) : http://localhost:8025
- API : http://localhost:4000/api/health

## Comptes de démonstration

- Admin : `admin@demo.local` / `password123`
- Superviseur : `supervisor@demo.local` / `password123`
- Agent : `agent@demo.local` / `password123`

## Fonctionnalités

- Authentification JWT avec rôles agent, superviseur et admin.
- Pointage entrée/sortie par quart, rapports liés au pointage actif et calcul des heures/paie.
- Gestion administrative des comptes et réinitialisation du mot de passe par courriel.
- Registre filtrable des rapports de quart pour les gestionnaires.
- File de plaintes classée par priorité et ancienneté avec assignation et historique d’action.
- Création et consultation d'incidents, rondes, accès et observations.
- Dashboard avec statistiques, risques et alertes.
- Rapport PDF périodique filtrable par date, type, risque et agent.
- Interface React responsive pour usage terrain.
- Quarts de travail avec assignation d'agent, statut, heures, pause, taux horaire et paie estimee.
- Taches assignees aux quarts avec priorite et suivi de statut.
- Rapports de quart et plaintes rattachees aux quarts.
