import os
import frontmatter
import uuid

BASE_DIR = os.path.join(os.getcwd(), "Boards")

class OpenBoardStorage:
    def __init__(self):
        if not os.path.exists(BASE_DIR):
            os.makedirs(BASE_DIR)
            os.makedirs(os.path.join(BASE_DIR, "Templates"))

    def get_boards(self):
        # Returns a list of board names by scanning directories
        return [d for d in os.listdir(BASE_DIR) if os.path.isdir(os.path.join(BASE_DIR, d)) and d != 'Templates']

    def create_card(self, board_name, list_name_id, card_title, data):
        # Generate a unique ID for the filename
        unique_id = uuid.uuid4().hex[:6]
        filename = f"{card_title}-{unique_id}.md"
        path = os.path.join(BASE_DIR, board_name, list_name_id, filename)
        
        # Create markdown with frontmatter
        post = frontmatter.Post(data.get('content', ''), **data.get('metadata', {}))
        
        with open(path, 'wb') as f:
            frontmatter.dump(post, f)
        return filename

    # Logic for atomic writes and renames would go here
