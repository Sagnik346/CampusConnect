# CampusConnect API

Flask API for CampusConnect events and registrations, backed by Supabase. This repository currently contains the backend service.

## Run locally

1. Create a Python virtual environment in `backend`.
2. Install dependencies with `pip install -r requirements.txt`.
3. Copy `.env.example` to `.env` and fill in `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` from your Supabase project.
4. Run `python app.py` from the `backend` directory.

The API root at `/` returns service information and is used as the Render health check.

## Deploy to Render

The root `render.yaml` defines a Python web service for the `backend` directory. In Render, create a Blueprint from this GitHub repository and deploy the `main` branch. When prompted, provide `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` as environment variables. Keep the Supabase key in Render's environment settings; do not commit it.

The Blueprint installs `requirements.txt` and starts the service with Gunicorn. The service needs the Supabase tables and access policies expected by `app.py` to be present for API requests to work.
## Before public production use

This API currently has no user authentication. Some routes accept a caller-supplied `user_id`, and the attendee route returns associated email addresses. Review the Supabase Row Level Security policies and add authorization or remove attendee email exposure before using this service with real user data on a public URL.
