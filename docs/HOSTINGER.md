# Hostinger setup

Import the dedicated private MAYA GitHub repository as a Node.js **Web App**. For a pilot, select the reviewed branch and use an assigned HTTPS hostname. The backend can run as a standalone Node.js service.

| Setting | Value |
|---|---|
| Framework | **Other** |
| Node.js version | **22.x** |
| Package manager | **npm** |
| Root directory | Repository root |
| Build command | **`npm run build`**. Vite compiles the React frontend into `dist/`. |
| Output directory | Leave blank for the Node.js server. It serves `dist/` from the project root. |
| Entry file | **`server.mjs`** |
| Environment | **`NODE_ENV=production`** |

Create a dedicated MySQL database in **MAYA Web App → Databases**. Apply [database/schema.sql](../database/schema.sql) and follow [database setup](DATABASE.md) for the first owner. Enter database and provider settings under the MAYA site's **Environment Variables** using the [server configuration](DEPLOYMENT.md). Restart the app after changing variables.

Verify the page loads over HTTPS, then send a POST to `/api/jarvis` with `{"action":"health"}`. A healthy live setup returns `{"ok":true,"liveConfigured":true}`. Sign in with the provisioned owner and verify that a lead or task survives a refresh. Check the voice path with a test account and synthetic question after provider keys are available.

Hostinger runs MariaDB for its MySQL service on Web and Cloud plans. Google and Meta authorization uses separate OAuth app configuration on a stable HTTPS origin.

References [Hostinger Node.js apps](https://www.hostinger.com/support/how-to-deploy-a-nodejs-website-in-hostinger/) · [Hostinger MySQL setup](https://www.hostinger.com/support/connecting-a-hostinger-mysql-database-to-a-node-js-application/).
