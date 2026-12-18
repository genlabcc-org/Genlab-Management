# React + Vite

## Manual Finance

See [Finance setup and verification](FINANCE.md) for the database migration, organization permissions, server credentials and pilot checks.

## Leave request status

The employee leave page reads the signed-in employee's requests through the server endpoint
`/api/leave-requests`. Configure these server environment variables locally in `.env` and
in the deployment environment:

- `VITE_FIREBASE_API_KEY` (already used by Firebase Auth)
- `VITE_SUPABASE_URL` (already used by Supabase)
- `SUPABASE_SERVICE_ROLE_KEY` (server only; never prefix this key with `VITE_`)

For local development, add the Supabase secret key to the ignored `.env` file:

```env
SUPABASE_SERVICE_ROLE_KEY=your-supabase-secret-key
```

Find this key in Supabase Project Settings → API Keys. Restart the Vite dev server after
adding it. For deployment, configure it as a server environment variable in the hosting
provider; do not commit it or put it in a frontend-exposed variable.

The endpoint verifies the Firebase ID token, finds the matching employee by email, and reads
only that employee's leave requests. The page refreshes requests periodically to show status
changes made by HR.

This template provides a minimal setup to get React working in Vite with HMR and some ESLint rules.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Oxc](https://oxc.rs)
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/)

## React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## Expanding the ESLint configuration

If you are developing a production application, we recommend using TypeScript with type-aware lint rules enabled. Check out the [TS template](https://github.com/vitejs/vite/tree/main/packages/create-vite/template-react-ts) for information on how to integrate TypeScript and [`typescript-eslint`](https://typescript-eslint.io) in your project.
