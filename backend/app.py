"""Public event and registration API backed by Supabase."""

import os
from typing import Any

from dotenv import load_dotenv
from flask import Flask, jsonify, request
from postgrest import APIError
from supabase import Client, create_client

load_dotenv()

app = Flask(__name__)

supabase_url = os.environ.get("SUPABASE_URL")
supabase_key = os.environ.get("SUPABASE_PUBLISHABLE_KEY")
if not supabase_url or not supabase_key:
    raise RuntimeError("SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY must be set")

supabase: Client = create_client(supabase_url, supabase_key)


@app.after_request
def add_cors_headers(response):
    """Allow browser clients hosted at any origin to call this API."""
    response.headers["Access-Control-Allow-Origin"] = "*"
    response.headers["Access-Control-Allow-Methods"] = "GET, POST, OPTIONS"
    response.headers["Access-Control-Allow-Headers"] = "Content-Type, Authorization"
    return response


def api_error(error: APIError):
    """Translate common database errors into the API's expected responses."""
    code = getattr(error, "code", None)
    message = getattr(error, "message", "Database request failed")
    if code == "23505":
        return jsonify({"error": "Registration already exists"}), 409
    if code == "23503":
        return jsonify({"error": "Referenced user or event does not exist"}), 400
    app.logger.exception("Supabase API error: %s", message)
    return jsonify({"error": "Database request failed"}), 500


@app.get("/")
def index():
    return jsonify({"service": "CampusConnect API", "endpoints": [
        "GET /api/events",
        "GET /api/events/<id>",
        "POST /api/registrations",
        "GET /api/me/registrations?user_id=<uuid>",
        "GET /api/events/<id>/registrations",
    ]})


@app.get("/api/events")
def list_events():
    try:
        result = supabase.table("events").select("*").execute()
        return jsonify(result.data), 200
    except APIError as error:
        return api_error(error)


@app.get("/api/events/<event_id>")
def get_event(event_id: str):
    try:
        result = (
            supabase.table("events")
            .select("*")
            .eq("id", event_id)
            .limit(1)
            .execute()
        )
        if not result.data:
            return jsonify({"error": "Event not found"}), 404
        return jsonify(result.data[0]), 200
    except APIError as error:
        return api_error(error)


@app.post("/api/registrations")
def create_registration():
    payload: Any = request.get_json(silent=True)
    if not isinstance(payload, dict):
        return jsonify({"error": "Request body must be a JSON object"}), 400

    user_id = payload.get("user_id")
    event_id = payload.get("event_id")
    if not user_id or not event_id:
        return jsonify({"error": "user_id and event_id are required"}), 400

    try:
        event_result = (
            supabase.table("events")
            .select("id, capacity")
            .eq("id", event_id)
            .limit(1)
            .execute()
        )
        if not event_result.data:
            return jsonify({"error": "Event not found"}), 404

        event = event_result.data[0]
        existing = (
            supabase.table("registrations")
            .select("id")
            .eq("user_id", user_id)
            .eq("event_id", event_id)
            .limit(1)
            .execute()
        )
        if existing.data:
            return jsonify({"error": "Registration already exists"}), 409

        capacity = event.get("capacity")
        if capacity is not None:
            count_result = (
                supabase.table("registrations")
                .select("id", count="exact")
                .eq("event_id", event_id)
                .execute()
            )
            if (count_result.count or 0) >= capacity:
                return jsonify({"error": "Event is full"}), 409

        result = (
            supabase.table("registrations")
            .insert({"user_id": user_id, "event_id": event_id})
            .execute()
        )
        registration = result.data[0] if result.data else {
            "user_id": user_id,
            "event_id": event_id,
        }
        return jsonify(registration), 201
    except APIError as error:
        return api_error(error)


@app.get("/api/me/registrations")
def current_user_registrations():
    # With authentication intentionally disabled, the caller supplies its user ID.
    user_id = request.args.get("user_id")
    if not user_id:
        return jsonify({"error": "user_id query parameter is required"}), 400

    try:
        result = (
            supabase.table("registrations")
            .select("*")
            .eq("user_id", user_id)
            .order("created_at", desc=True)
            .execute()
        )
        return jsonify(result.data), 200
    except APIError as error:
        return api_error(error)


@app.get("/api/events/<event_id>/registrations")
def event_registrations(event_id: str):
    """List attendees publicly; this route has no organizer authorization."""
    try:
        event_result = (
            supabase.table("events")
            .select("id")
            .eq("id", event_id)
            .limit(1)
            .execute()
        )
        if not event_result.data:
            return jsonify({"error": "Event not found"}), 404

        registrations = (
            supabase.table("registrations")
            .select("*")
            .eq("event_id", event_id)
            .order("created_at")
            .execute()
        )
        user_ids = list({row["user_id"] for row in registrations.data if row.get("user_id")})
        users_by_id = {}
        if user_ids:
            users = (
                supabase.table("users")
                .select("id, email")
                .in_("id", user_ids)
                .execute()
            )
            users_by_id = {user["id"]: user for user in users.data}

        attendees = [
            {**row, "user": users_by_id.get(row.get("user_id"))}
            for row in registrations.data
        ]
        return jsonify(attendees), 200
    except APIError as error:
        return api_error(error)


if __name__ == "__main__":
    app.run(debug=True)
