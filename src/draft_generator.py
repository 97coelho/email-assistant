import os
import uuid
from email.message import EmailMessage

class DraftGenerator:
    def __init__(self, drafts_dir="drafts"):
        self.drafts_dir = os.path.abspath(drafts_dir)
        if not os.path.exists(self.drafts_dir):
            os.makedirs(self.drafts_dir)

    def create_draft(self, to_email, subject, body_text, body_html=None):
        """
        Creates an .eml draft file that can be opened in Thunderbird.
        Thunderbird recognizes the X-Unsent header to treat it as a draft.
        """
        msg = EmailMessage()
        
        # Thunderbird specific header to treat this as a draft
        msg['X-Unsent'] = '1'
        
        msg['Subject'] = subject
        msg['To'] = to_email

        # Set plain text content
        msg.set_content(body_text)

        # Add HTML alternative if provided
        if body_html:
            msg.add_alternative(body_html, subtype='html')

        # Generate a unique filename
        safe_subject = "".join(c for c in subject if c.isalnum() or c in (' ', '-', '_')).rstrip()
        safe_subject = safe_subject.replace(' ', '_')[:30]
        filename = f"{safe_subject}_{uuid.uuid4().hex[:6]}.eml"
        
        filepath = os.path.join(self.drafts_dir, filename)

        try:
            with open(filepath, 'wb') as f:
                f.write(bytes(msg))
            print(f"Draft saved successfully to: {filepath}")
            return filepath
        except Exception as e:
            print(f"Failed to create draft: {e}")
            return None

if __name__ == "__main__":
    print("Testing Draft Generator...")
    generator = DraftGenerator()
    draft_path = generator.create_draft(
        to_email="cliente@exemplo.com.br",
        subject="Re: Dúvida sobre o projeto",
        body_text="Olá,\n\nConforme conversamos, o projeto está avançando dentro do cronograma.\n\nAbraços,\nMatheus"
    )
    if draft_path:
        print(f"\nTo open in Thunderbird, run:\nthunderbird {draft_path}")
