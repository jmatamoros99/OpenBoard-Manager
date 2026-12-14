import os, json, datetime, frontmatter
import markdown, re
# from bs4 import BeautifulSoup
from google.auth.transport.requests import Request
from google.oauth2.credentials import Credentials
from google_auth_oauthlib.flow import Flow
from googleapiclient.discovery import build
from google.auth.exceptions import RefreshError

SCOPES = ['https://www.googleapis.com/auth/calendar.events']
BASE_DIR = "Boards"
GOOGLE_DIR = "google"
TOKEN_FILE = os.path.join(GOOGLE_DIR, "token.json")
CREDENTIALS_FILE = os.path.join(GOOGLE_DIR, "credentials.json")


class CalendarAuthRequired(Exception):
    """Exception raised when Google Calendar needs user re-authentication via frontend."""
    pass


def get_credentials_info() -> dict:
    """Returns metadata about google/credentials.json and google/token.json without exposing secrets."""
    has_creds = os.path.exists(CREDENTIALS_FILE)
    client_type = "none"
    if has_creds:
        try:
            with open(CREDENTIALS_FILE, "r", encoding="utf-8") as f:
                raw = json.load(f)
            if isinstance(raw, dict):
                if "web" in raw:
                    client_type = "web"
                elif "installed" in raw:
                    client_type = "installed"
        except Exception:
            client_type = "invalid"

    has_token = os.path.exists(TOKEN_FILE)
    connected = False
    if has_token:
        try:
            creds = Credentials.from_authorized_user_file(TOKEN_FILE, SCOPES)
            connected = bool(creds and (creds.valid or creds.refresh_token))
        except Exception:
            connected = False

    return {
        "has_credentials": has_creds,
        "client_type": client_type,
        "has_token": has_token,
        "connected": connected,
    }


def save_credentials_json(raw_json_str: str) -> str:
    """Validates and saves an OAuth 2.0 credentials JSON payload to google/credentials.json."""
    try:
        parsed = json.loads(raw_json_str)
    except Exception as e:
        raise ValueError(f"Invalid JSON: {e}")

    if not isinstance(parsed, dict) or not any(k in parsed for k in ("web", "installed")):
        raise ValueError("Invalid Google OAuth credentials JSON (expected top-level 'web' or 'installed' key).")

    section = parsed.get("web") or parsed.get("installed") or {}
    if not section.get("client_id") or not section.get("client_secret"):
        raise ValueError("Credentials JSON is missing 'client_id' or 'client_secret'.")

    os.makedirs(GOOGLE_DIR, exist_ok=True)
    with open(CREDENTIALS_FILE, "w", encoding="utf-8") as f:
        json.dump(parsed, f, indent=2)
    return "web" if "web" in parsed else "installed"


def build_web_oauth_flow(redirect_uri: str, state: str = None, code_verifier: str = None) -> Flow:
    """Builds a Google OAuth2 Flow for Flask web callback (works locally and in Docker)."""
    if not os.path.exists(CREDENTIALS_FILE):
        raise CalendarAuthRequired("Missing google/credentials.json. Upload credentials first.")
    flow = Flow.from_client_secrets_file(
        CREDENTIALS_FILE,
        scopes=SCOPES,
        state=state,
        redirect_uri=redirect_uri,
    )
    if code_verifier:
        flow.code_verifier = code_verifier
    return flow


def save_token_credentials(creds: Credentials):
    """Persists authorized OAuth2 credentials to google/token.json."""
    os.makedirs(GOOGLE_DIR, exist_ok=True)
    with open(TOKEN_FILE, "w", encoding="utf-8") as token:
        token.write(creds.to_json())


def disconnect_google_account():
    """Removes google/token.json to disconnect the current Google account."""
    if os.path.exists(TOKEN_FILE):
        os.remove(TOKEN_FILE)


def is_sync_enabled() -> bool:
    """Returns True only when both google/credentials.json and google/token.json exist."""
    return os.path.exists(CREDENTIALS_FILE) and os.path.exists(TOKEN_FILE)


def get_calendar_service():
    creds = None
    if os.path.exists(TOKEN_FILE):
        creds = Credentials.from_authorized_user_file(TOKEN_FILE, SCOPES)
    if not creds or not creds.valid:
        if creds and creds.expired and creds.refresh_token:
            try:
                creds.refresh(Request())
                save_token_credentials(creds)
            except RefreshError:
                # The refresh token itself has expired or been revoked.
                # Wipe the dead token file so we don't repeatedly fail on it.
                if os.path.exists(TOKEN_FILE):
                    os.remove(TOKEN_FILE)
                raise CalendarAuthRequired("Google session expired. Re-authentication required.")
        else:
            raise CalendarAuthRequired("Google Calendar authentication required via web OAuth flow.")

    return build('calendar', 'v3', credentials=creds)

def sync_deadlines():
    service = get_calendar_service()
    
    for root, dirs, files in os.walk(BASE_DIR):
        for f in files:
            if f.endswith(".md") and not f.startswith("."):
                path = os.path.join(root, f)
                post = frontmatter.load(path)
                deadline = post.metadata.get('deadline')
                card_id = f.rsplit('-', 1)[-1].replace('.md', '')
                
                if deadline:
                    # Create a simple all-day event
                    event = {
                        'summary': f"📌 {f.rsplit('-', 1)[0]}",
                        'description': f"OpenBoard Card ID: {card_id}",
                        'start': {'date': deadline},
                        'end': {'date': deadline},
                        'extendedProperties': {
                            'private': {'card_id': card_id}
                        }
                    }
                    
                    # Logic to prevent duplicates could be added here by 
                    # searching for existing events with the same card_id
                    service.events().insert(calendarId='primary', body=event).execute()
                    print(f"Synced: {f}")

def sync_single_card(post, filename, board_url, base_url):
    service = get_calendar_service()
    deadline = post.metadata.get('deadline')
    card_id = filename.rsplit('-', 1)[-1].replace('.md', '')
    title = post.metadata.get('title') or filename.rsplit('-', 1)[0]
    
    content = post.content
    lines = content.split('\n')
    cleaned_lines = []
    
    for line in lines:
        processed_line = line.strip()
        if not processed_line: continue
        
        # 1. Handle Images: Replace ONLY the image syntax, not the whole line
        # This prevents deleting a link if it's on the same line as an image
        processed_line = re.sub(r'!\[.*?\]\(.*?\)', '<b>[Image Attachment]</b>', processed_line)
        
        # 2. Handle File Links: Convert [Text](/api/...) to <a href="http://...">Text</a>
        if '[' in processed_line and '](' in processed_line:
            # Fix relative paths to absolute URLs
            processed_line = processed_line.replace('(/api/assets/', f'({base_url}/api/assets/')
            # Convert Markdown links to HTML <a> tags
            processed_line = re.sub(r'\[([^\]]+)\]\(([^\)]+)\)', r'<a href="\2">\1</a>', processed_line)

        # 3. Standardize Bullets
        if processed_line.startswith(('-', '*')) and not processed_line.startswith(('---', '***')):
            processed_line = re.sub(r'^[-*]\s*', '• ', processed_line)
        # Handle numbered lists (e.g., 1. q)
        elif re.match(r'^\d+\.', processed_line):
            processed_line = re.sub(r'^(\d+)\.\s*', r'\1. ', processed_line)
            
        cleaned_lines.append(processed_line)

    # Join with single breaks for high density
    html_description = "<br>".join(cleaned_lines)
    direct_card_url = f"{board_url}#card-{card_id}"

    full_description = (
        f"{html_description}<br>"
        f"<br>--------------------------<br>"
        f"🔗 <b>Link to Card:</b> <a href='{direct_card_url}'>{direct_card_url}</a><br>"
        f"🆔 <b>Card ID:</b> {card_id}"
    )

    events_result = service.events().list(calendarId='primary', q=card_id).execute()
    events = events_result.get('items', [])

    if not deadline:
        for event in events:
            service.events().delete(calendarId='primary', eventId=event['id']).execute()
        return

    event_body = {
        'summary': f"📌 {title}",
        'description': full_description,
        'start': {'date': deadline},
        'end': {'date': deadline},
    }

    if events:
        service.events().update(calendarId='primary', eventId=events[0]['id'], body=event_body).execute()
    else:
        service.events().insert(calendarId='primary', body=event_body).execute()

if __name__ == '__main__':
    sync_deadlines()
