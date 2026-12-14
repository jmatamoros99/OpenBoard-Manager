import os, datetime, frontmatter
import markdown, re
# from bs4 import BeautifulSoup
from google.auth.transport.requests import Request
from google.oauth2.credentials import Credentials
from google_auth_oauthlib.flow import InstalledAppFlow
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

def get_calendar_service():
    creds = None
    if os.path.exists(TOKEN_FILE):
        creds = Credentials.from_authorized_user_file(TOKEN_FILE, SCOPES)
    if not creds or not creds.valid:
        if creds and creds.expired and creds.refresh_token:
            try:
                creds.refresh(Request())
            except RefreshError:
                # The refresh token itself has expired or been revoked. 
                # Wipe the dead token file so we don't repeatedly fail on it.
                if os.path.exists(TOKEN_FILE):
                    os.remove(TOKEN_FILE)
                raise CalendarAuthRequired("Google session expired. Re-authentication required.")
        else:
            # Note: run_local_server works if running the application locally on your desktop.
            # If the app runs inside a decoupled environment/fetch pool, this will stall, 
            # so we raise the exception to allow app.py to handle the flow smoothly.
            try:
                flow = InstalledAppFlow.from_client_secrets_file(CREDENTIALS_FILE, SCOPES)
                creds = flow.run_local_server(port=0)
                os.makedirs(GOOGLE_DIR, exist_ok=True)
                with open(TOKEN_FILE, 'w') as token:
                    token.write(creds.to_json())
            except Exception:
                raise CalendarAuthRequired("Authentication setup failed. Credentials renewal required.")
                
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
