# SCHOOL-ATTENDANCE-SYSTEM

Caraga National High School attendance management system.

## Project structure

- `frontend/` — HTML pages, browser JavaScript, CSS, images, and Netlify redirects.
- `backend/` — Firebase configuration, Firestore security rules, and database indexes.
- `netlify.toml` — Netlify deployment configuration. It publishes `frontend/`.

## Firebase deployment

Run Firebase commands using the backend configuration:

```powershell
firebase deploy --config backend/firebase.json --only firestore:rules,firestore:indexes
```
