
"""CampusConnect API backed by Supabase."""

import os
from typing import Any

from dotenv import load_dotenv
from flask import Flask, jsonify, request
from postgrest import APIError
from supabase import Client, create_client

# --------------------------------------------------
# 1. ENVIRONMENT CONFIGURATION
# --------------------------------------------------

load_dotenv()

app = Flask(__name__)

url = os.environ.get("SUPABASE_URL")
key = os.environ.get("SUPABASE_PUBLISHABLE_KEY")

if not url or not key:
    raise RuntimeError(
        "SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY must be set"
    )

supabase: Client = create_client(url, key)


# --------------------------------------------------
# 2. CORS CONFIGURATION
# --------------------------------------------------

@app.after_request
def cors(response):
    response.headers["Access-Control-Allow-Origin"] = "*"
    response.headers["Access-Control-Allow-Methods"] = (
        "GET, POST, PATCH, DELETE, OPTIONS"
    )
    response.headers["Access-Control-Allow-Headers"] = (
        "Content-Type, Authorization"
    )
    return response


@app.route("/api/<path:_path>", methods=["OPTIONS"])
def preflight(_path):
    return "", 204


# --------------------------------------------------
# 3. ERROR HANDLING
# --------------------------------------------------

def api_error(error: APIError):

    code = getattr(error, "code", None)
    message = getattr(
        error,
        "message",
        "Database request failed"
    )

    app.logger.error(
        "Supabase API error (%s): %s",
        code,
        message
    )

    if code == "23505":
        return jsonify({
            "error": "Registration already exists"
        }), 409

    if code == "23503":
        return jsonify({
            "error": "Referenced user or event does not exist"
        }), 400

    if code == "42501":
        return jsonify({
            "error": "Database permission denied. Check Supabase RLS policies."
        }), 403

    return jsonify({
        "error": "Database request failed"
    }), 500


# --------------------------------------------------
# 4. HOME ROUTE
# --------------------------------------------------

@app.get("/")
def index():

    return jsonify({
        "service": "CampusConnect API",
        "status": "running",
        "endpoints": [
            "GET/POST /api/events",
            "GET/PATCH/DELETE /api/events/<id>",
            "POST/DELETE /api/registrations",
            "GET /api/me/registrations?user_id=<uuid>",
            "GET /api/events/<id>/registrations"
        ]
    })


# --------------------------------------------------
# 5. GET ALL EVENTS
# --------------------------------------------------

@app.get("/api/events")
def list_events():

    try:

        result = (
            supabase.table("events")
            .select("*")
            .execute()
        )

        registrations = (
            supabase.table("registrations")
            .select("event_id")
            .execute()
        )

        counts = {}

        for row in registrations.data:

            event_id = row.get("event_id")

            if event_id:
                counts[event_id] = (
                    counts.get(event_id, 0) + 1
                )

        events = []

        for event in result.data:

            event_id = event.get("id")

            events.append({
                **event,
                "registration_count": counts.get(
                    event_id,
                    0
                )
            })

        return jsonify(events), 200

    except APIError as error:
        return api_error(error)


# --------------------------------------------------
# 6. CREATE NEW EVENT
# --------------------------------------------------

@app.post("/api/events")
def create_event():

    payload: Any = request.get_json(silent=True)

    if not isinstance(payload, dict):
        return jsonify({
            "error": "Request body must be a JSON object"
        }), 400

    required = (
        "name",
        "category",
        "date",
        "time",
        "venue",
        "capacity",
        "description",
        "organizer"
    )

    if any(
        payload.get(field) in (None, "")
        for field in required
    ):
        return jsonify({
            "error": "All event fields are required"
        }), 400

    try:

        event_data = {
            **{
                field: payload[field]
                for field in required
            },
            "image": payload.get("image"),
            "is_open": True
        }

        result = (
            supabase.table("events")
            .insert(event_data)
            .execute()
        )

        if not result.data:
            return jsonify({
                "error": "Event creation failed"
            }), 500

        return jsonify(result.data[0]), 201

    except APIError as error:
        return api_error(error)


# --------------------------------------------------
# 7. GET SINGLE EVENT
# --------------------------------------------------

@app.get("/api/events/<event_id>")
def get_event(event_id):

    try:

        result = (
            supabase.table("events")
            .select("*")
            .eq("id", event_id)
            .limit(1)
            .execute()
        )

        if not result.data:
            return jsonify({
                "error": "Event not found"
            }), 404

        count = (
            supabase.table("registrations")
            .select("id", count="exact")
            .eq("event_id", event_id)
            .execute()
        )

        event = {
            **result.data[0],
            "registration_count": count.count or 0
        }

        return jsonify(event), 200

    except APIError as error:
        return api_error(error)


# --------------------------------------------------
# 8. UPDATE EVENT
# --------------------------------------------------

@app.patch("/api/events/<event_id>")
def update_event(event_id):

    payload: Any = request.get_json(silent=True)

    allowed = {
        "name",
        "category",
        "date",
        "time",
        "venue",
        "capacity",
        "description",
        "organizer",
        "image",
        "is_open"
    }

    if (
        not isinstance(payload, dict)
        or not payload
        or set(payload) - allowed
    ):
        return jsonify({
            "error": "Provide valid event fields"
        }), 400

    try:

        result = (
            supabase.table("events")
            .update(payload)
            .eq("id", event_id)
            .execute()
        )

        if not result.data:
            return jsonify({
                "error": "Event not found"
            }), 404

        return jsonify(result.data[0]), 200

    except APIError as error:
        return api_error(error)


# --------------------------------------------------
# 9. DELETE EVENT
# --------------------------------------------------

@app.delete("/api/events/<event_id>")
def delete_event(event_id):

    try:

        result = supabase.rpc(
            "delete_event_and_registrations",
            {
                "p_event_id": event_id
            }
        ).execute()

        if not result.data:
            return jsonify({
                "error": "Event not found"
            }), 404

        return jsonify({
            "deleted": True
        }), 200

    except APIError as error:
        return api_error(error)


# --------------------------------------------------
# 10. CREATE EVENT REGISTRATION
# --------------------------------------------------

@app.post("/api/registrations")
def create_registration():

    payload: Any = request.get_json(silent=True)

    if (
        not isinstance(payload, dict)
        or not payload.get("user_id")
        or not payload.get("event_id")
    ):
        return jsonify({
            "error": "user_id and event_id are required"
        }), 400

    try:

        result = supabase.rpc(
            "register_for_event",
            {
                "p_user_id": payload["user_id"],
                "p_event_id": payload["event_id"]
            }
        ).execute()

        data = result.data

        if isinstance(data, list):
            data = data[0] if data else {}

        return jsonify(data), 201

    except APIError as error:

        code = getattr(error, "code", None)

        if code in ("23505", "P0001"):
            return jsonify({
                "error": getattr(
                    error,
                    "message",
                    "Registration rejected"
                )
            }), 409

        return api_error(error)


# --------------------------------------------------
# 11. DELETE REGISTRATION
# --------------------------------------------------

@app.delete("/api/registrations")
def delete_registration():

    user_id = request.args.get("user_id")
    event_id = request.args.get("event_id")

    if not user_id or not event_id:
        return jsonify({
            "error": "user_id and event_id are required"
        }), 400

    try:

        result = (
            supabase.table("registrations")
            .delete()
            .eq("user_id", user_id)
            .eq("event_id", event_id)
            .execute()
        )

        if not result.data:
            return jsonify({
                "error": "Registration not found"
            }), 404

        return jsonify({
            "deleted": True
        }), 200

    except APIError as error:
        return api_error(error)


# --------------------------------------------------
# 12. GET CURRENT USER REGISTRATIONS
# --------------------------------------------------

@app.get("/api/me/registrations")
def current_user_registrations():

    user_id = request.args.get("user_id")

    if not user_id:
        return jsonify({
            "error": "user_id query parameter is required"
        }), 400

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


# --------------------------------------------------
# 13. GET EVENT PARTICIPANTS
# --------------------------------------------------

@app.get("/api/events/<event_id>/registrations")
def event_registrations(event_id):

    try:

        event = (
            supabase.table("events")
            .select("id")
            .eq("id", event_id)
            .limit(1)
            .execute()
        )

        if not event.data:
            return jsonify({
                "error": "Event not found"
            }), 404

        registrations = (
            supabase.table("registrations")
            .select("*")
            .eq("event_id", event_id)
            .order("created_at")
            .execute()
        )

        ids = list({
            row["user_id"]
            for row in registrations.data
            if row.get("user_id")
        })

        users = (
            supabase.table("users")
            .select("*")
            .in_("id", ids)
            .execute()
            if ids
            else None
        )

        by_id = {
            row["id"]: row
            for row in users.data
        } if users else {}

        participants = [
            {
                **row,
                "user": by_id.get(row.get("user_id"))
            }
            for row in registrations.data
        ]

        return jsonify(participants), 200

    except APIError as error:
        return api_error(error)


# --------------------------------------------------
# 14. RUN FLASK SERVER
# --------------------------------------------------

if __name__ == "__main__":

    app.run(
        host="127.0.0.1",
        port=5000,
        debug=True
    )
