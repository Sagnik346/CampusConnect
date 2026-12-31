# CampusConnect

CampusConnect is a React frontend and Flask API backed by Supabase. It has Student and Organizer workspaces without authentication. Since there is no login, enter an existing Supabase `users.id` UUID in the top bar to use student registrations. The Organizer workspace manages the shared event list.

## Run locally

1. Run `backend/migrations/atomic_registrations.sql` in the Supabase SQL editor. It adds `events.is_open`, prevents duplicate user/event pairs, and creates the row-locked registration RPC used to avoid overbooking. Resolve existing duplicate user/event pairs before applying the unique index.
2. Create a Python virtual environment in `backend`, install `requirements.txt`, and configure `backend/.env` from `.env.example` with `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY`.
3. Start the API with `python app.py` from `backend` (default `http://127.0.0.1:5000`).
4. In `frontend`, run `npm install`, copy `.env.example` to `.env` if the API is not at the default URL, then run `npm run dev`.

The frontend uses the existing `events`, `registrations`, and `users` tables. Event records are expected to contain `name`, `category`, `date`, `time`, `venue`, `capacity`, `description`, `organizer`, and optionally `image`; registrations use `user_id` and `event_id`; users are selected by `id`. Keep `SUPABASE_PUBLISHABLE_KEY` in the backend only.

The API root at `/` returns service information and is used as the Render health check. The root `render.yaml` continues to deploy the backend.

## Deploy the frontend to Vercel

Create a Vercel project from this repository and set **Root Directory** to `frontend`. The included `frontend/vercel.json` uses Vite, `npm ci`, `npm run build`, and `dist`, and rewrites browser routes to the React entry page.

Add this environment variable in Vercel under **Settings → Environment Variables** for Production (and Preview/Development if those deployments should use the live API):

| Name | Value |
| --- | --- |
| `VITE_API_URL` | `https://campusconnect-api.onrender.com` |

The Render URL above follows the `campusconnect-api` service name in `render.yaml`. If Render shows a different generated domain or a custom domain in the service settings, use that exact HTTPS origin instead. Production also upgrades an `http://*.onrender.com` value to HTTPS automatically. Redeploy after changing Vercel environment variables because Vite embeds them at build time. Do not add a trailing path such as `/api`; the frontend appends its API routes.

The Flask API permits cross-origin `GET`, `POST`, `PATCH`, `DELETE`, and `OPTIONS` requests with JSON and Authorization headers. The frontend sends JSON requests to the absolute API origin and requires HTTPS in production; local Vite development defaults to `http://127.0.0.1:5000` unless `VITE_API_URL` is set.

## Before public production use

This API intentionally has no user authentication or organizer authorization. The caller-supplied user ID and public attendee endpoint are suitable for local demos, not a public deployment with real user data. Configure Supabase RLS and add authorization before exposing this API publicly. CORS currently permits all origins.
