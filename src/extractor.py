import os
import mailbox
import email
from email.header import decode_header
from bs4 import BeautifulSoup

class LocalThunderbirdExtractor:
    def __init__(self, profile_path=None):
        """
        Initializes the extractor with the path to the Thunderbird profile.
        On Ubuntu, it's typically ~/.thunderbird/<random_string>.default-release/
        If not provided, it will try to find it automatically.
        """
        self.profile_path = profile_path or self._find_default_profile()
        if not self.profile_path or not os.path.exists(self.profile_path):
            raise FileNotFoundError(f"Thunderbird profile not found at: {self.profile_path}. Please provide the correct path.")

    def _find_default_profile(self):
        """Attempts to locate the default Thunderbird profile on Linux"""
        base_paths = [
            os.path.expanduser('~/.thunderbird'),
            os.path.expanduser('~/.var/app/org.mozilla.Thunderbird/.thunderbird'),
            os.path.expanduser('~/snap/thunderbird/common/.thunderbird')
        ]

        for base in base_paths:
            if os.path.exists(base):
                # Search for the profiles.ini or directories ending with 'default' or 'default-release'
                for item in os.listdir(base):
                    if item.endswith('.default') or item.endswith('.default-release'):
                        return os.path.join(base, item)
        return None

    def _decode_str(self, s):
        """Decodes email headers like Subject or From"""
        if not s:
            return ""
        decoded_list = decode_header(s)
        header_str = ""
        for text, charset in decoded_list:
            if isinstance(text, bytes):
                try:
                    header_str += text.decode(charset or 'utf-8', errors='replace')
                except LookupError:
                    header_str += text.decode('utf-8', errors='replace')
            else:
                header_str += str(text)
        return header_str

    def _extract_body(self, msg):
        """Extracts the plain text or HTML body from the email message"""
        body = ""
        html_body = ""

        if msg.is_multipart():
            for part in msg.walk():
                content_type = part.get_content_type()
                content_disposition = str(part.get("Content-Disposition"))

                # Ignore attachments
                if "attachment" in content_disposition:
                    continue

                try:
                    payload = part.get_payload(decode=True)
                    if payload:
                        charset = part.get_content_charset() or 'utf-8'
                        text = payload.decode(charset, errors='ignore')

                        if content_type == "text/plain":
                            body += text
                        elif content_type == "text/html":
                            html_body += text
                except Exception as e:
                    pass
        else:
            try:
                payload = msg.get_payload(decode=True)
                if payload:
                    charset = msg.get_content_charset() or 'utf-8'
                    text = payload.decode(charset, errors='ignore')
                    if msg.get_content_type() == "text/plain":
                        body = text
                    elif msg.get_content_type() == "text/html":
                        html_body = text
            except Exception:
                pass

        # Prefer plain text if available and not empty, otherwise parse HTML
        if body.strip():
            return body.strip()
        elif html_body.strip():
            soup = BeautifulSoup(html_body, 'html.parser')
            for script in soup(["script", "style"]):
                script.extract()
            text = soup.get_text(separator=' ')
            lines = (line.strip() for line in text.splitlines())
            return '\n'.join(chunk for chunk in (phrase.strip() for line in lines for phrase in line.split("  ")) if chunk)

        return ""

    def read_mbox(self, mbox_file_path, limit=20, search_term=None):
        """
        Reads a specific mbox file and returns a list of dictionaries with email data.
        If search_term is provided, it reads backwards through the ENTIRE mailbox
        until it finds 'limit' number of emails matching the term in Subject, From or To.
        """
        if not os.path.exists(mbox_file_path):
            raise FileNotFoundError(f"Mbox file not found: {mbox_file_path}")

        print(f"Reading mailbox: {mbox_file_path}")
        if search_term:
            print(f"Filtering for keyword: '{search_term}'")
            
        extracted_data = []

        try:
            mb = mailbox.mbox(mbox_file_path)
            
            # Start from the newest emails
            msg_keys = list(mb.keys())
            msg_keys.reverse()
            
            search_lower = search_term.lower() if search_term else None

            for key in msg_keys:
                if len(extracted_data) >= limit:
                    break
                    
                msg = mb.get_message(key)
                
                subject = self._decode_str(msg.get("Subject", ""))
                from_addr = self._decode_str(msg.get("From", ""))
                to_addr = self._decode_str(msg.get("To", ""))
                
                # Filter logic
                if search_lower:
                    match_found = (
                        search_lower in subject.lower() or
                        search_lower in from_addr.lower() or
                        search_lower in to_addr.lower()
                    )
                    if not match_found:
                        continue # Skip this email, keep searching backwards

                email_info = {
                    "date": msg.get("Date", ""),
                    "subject": subject,
                    "from": from_addr,
                    "to": to_addr,
                    "body": self._extract_body(msg)[:2000],  # Limit size for LLM
                    "message_id": msg.get("Message-ID", "")
                }
                extracted_data.append(email_info)

            print(f"Successfully extracted {len(extracted_data)} emails.")
            return extracted_data

        except Exception as e:
            print(f"Error reading mbox: {e}")
            return []

    def get_inbox_path(self, account_dir_name=None):
        """
        Constructs the path to the INBOX file based on the profile.
        account_dir_name is usually something like 'imap-mail.outlook.com'
        """
        # Search inside ImapMail and Mail directories
        for mail_type in ['ImapMail', 'Mail']:
            base_mail_path = os.path.join(self.profile_path, mail_type)
            if not os.path.exists(base_mail_path):
                continue

            accounts = os.listdir(base_mail_path)

            for account in accounts:
                if account_dir_name and account_dir_name not in account:
                    continue

                account_path = os.path.join(base_mail_path, account)
                inbox_path = os.path.join(account_path, 'INBOX')

                # In Thunderbird, the actual email file has NO extension
                # The .msf file is just the index
                if os.path.isfile(inbox_path):
                    return inbox_path

        return None

if __name__ == "__main__":
    print("Testing Local Thunderbird Extractor...")
    try:
        extractor = LocalThunderbirdExtractor()
        print(f"Found Profile: {extractor.profile_path}")

        inbox = extractor.get_inbox_path()
        if inbox:
            print(f"Found INBOX at: {inbox}")
            emails = extractor.read_mbox(inbox, limit=5)
            for e in emails:
                print(f"- [{e['date']}] {e['from']} : {e['subject']}")
        else:
            print("Could not locate INBOX file. Make sure Thunderbird has downloaded emails offline.")
    except Exception as e:
        print(e)
