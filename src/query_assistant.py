import os
import json
import g4f
from g4f.client import Client
from dotenv import load_dotenv

from extractor import LocalThunderbirdExtractor
from draft_generator import DraftGenerator

load_dotenv()

class QueryAssistant:
    def __init__(self):
        # g4f Client acts as a drop-in replacement for OpenAI client
        # No API Key is needed!
        self.client = Client()
        self.extractor = LocalThunderbirdExtractor()
        self.drafter = DraftGenerator()

    def _extract_keywords(self, query: str):
        """Uses the LLM to quickly extract names or keywords to search in the mailbox"""
        system = "Você extrai APENAS o nome ou entidade principal (uma ou duas palavras) da frase para ser usado numa busca. Retorne apenas a palavra e nada mais. Se não houver nome, retorne vazio."
        prompt = f"Extraia a palavra-chave de busca para essa instrução: '{query}'"
        
        print("Entendendo de quem você está falando...")
        response = self._call_llm(system, prompt)
        
        keyword = response.strip().replace("'", "").replace('"', '')
        if len(keyword) > 20 or keyword.lower() in ['resumo', 'email', 'e-mail', 'vazio', 'none']:
            return None
        return keyword

    def _get_emails(self, email_limit: int = 20, search_term: str = None):
        """Fetches emails from the local Thunderbird mailbox, optionally filtering by keyword."""
        inbox_path = self.extractor.get_inbox_path()
        if not inbox_path:
            return None, "Não foi possível encontrar a pasta de e-mails local do Thunderbird."

        emails = self.extractor.read_mbox(inbox_path, limit=email_limit, search_term=search_term)
        if not emails:
            if search_term:
                return None, f"Não encontrei e-mails sobre '{search_term}' para analisar."
            return None, "Não encontrei e-mails para analisar."

        return emails, None

    def _build_context(self, emails):
        """Formats emails into a text context for the LLM."""
        context_data = []
        for e in emails:
            context_data.append(
                f"De: {e['from']} | Data: {e['date']} | Assunto: {e['subject']}\n"
                f"Corpo: {e['body'][:500]}"
            )
        return "\n\n---\n\n".join(context_data)

    def _call_llm(self, system_prompt, user_prompt):
        """Sends a prompt to g4f and returns the response text."""
        try:
            # We use gpt-4o as a hint to the free providers
            response = self.client.chat.completions.create(
                model="gpt-4o",
                messages=[
                    {"role": "system", "content": system_prompt},
                    {"role": "user", "content": user_prompt}
                ],
                # Temperature is not always respected by free providers, but we pass it anyway
                temperature=0.3
            )
            return response.choices[0].message.content
        except Exception as e:
            return f"Erro ao comunicar com a IA g4f: {e}"

    def ask(self, query: str, email_limit: int = 15):
        """
        Fetches recent emails (filtered by keyword if necessary) and asks the LLM.
        """
        keyword = self._extract_keywords(query)
        
        print(f"Buscando até {email_limit} e-mails do Thunderbird...")
        emails, error = self._get_emails(email_limit, search_term=keyword)
        if error:
            return error

        context_text = self._build_context(emails)

        system_prompt = (
            "Você é um assistente pessoal especializado em organizar, "
            "resumir e buscar informações em caixas de entrada de e-mail."
        )

        user_prompt = f"""Você é um assistente de inteligência artificial analisando a caixa de e-mails do usuário.
Abaixo estão os últimos e-mails recebidos.
Use APENAS essas informações para responder à pergunta do usuário. Se a resposta não estiver nos e-mails, diga que não sabe.

E-MAILS RECENTES:
{context_text}

PERGUNTA DO USUÁRIO: {query}
"""

        print(f"Enviando consulta para a IA g4f ({len(emails)} e-mails no contexto)...")
        return self._call_llm(system_prompt, user_prompt)

    def draft_reply(self, query: str, email_limit: int = 15):
        """
        Reads recent emails, identifies which one to reply to, and saves a draft.
        """
        keyword = self._extract_keywords(query)
        
        print(f"Buscando até {email_limit} e-mails do Thunderbird...")
        emails, error = self._get_emails(email_limit, search_term=keyword)
        if error:
            return error

        context_text = self._build_context(emails)

        system_prompt = (
            "Você é um assistente pessoal que redige respostas de e-mail profissionais "
            "em nome do usuário. Responda sempre em português brasileiro, de forma "
            "educada e objetiva."
        )

        user_prompt = f"""Abaixo estão os últimos e-mails recebidos pelo usuário.
Com base na instrução do usuário, identifique o e-mail correto e redija uma resposta.

Responda APENAS no formato JSON abaixo, sem texto extra:
{{
  "to_email": "endereço do remetente original",
  "subject": "Re: assunto original",
  "body": "texto da resposta redigida"
}}

E-MAILS RECENTES:
{context_text}

INSTRUÇÃO DO USUÁRIO: {query}
"""

        print(f"Gerando rascunho com a IA g4f ({len(emails)} e-mails no contexto)...")
        response = self._call_llm(system_prompt, user_prompt)

        # Parse the JSON response from the LLM
        try:
            # Clean markdown code blocks if the LLM wraps the JSON
            cleaned = response.strip()
            if cleaned.startswith("```"):
                cleaned = "\n".join(cleaned.split("\n")[1:])
            if cleaned.endswith("```"):
                cleaned = "\n".join(cleaned.split("\n")[:-1])
            # Sometimes free providers add weird text before/after json
            start = cleaned.find("{")
            end = cleaned.rfind("}")
            if start != -1 and end != -1:
                cleaned = cleaned[start:end+1]

            reply_data = json.loads(cleaned)

            draft_path = self.drafter.create_draft(
                to_email=reply_data.get("to_email", "desconhecido"),
                subject=reply_data.get("subject", "Sem Assunto"),
                body_text=reply_data.get("body", response)
            )

            if draft_path:
                print(f"\n✅ Rascunho criado! Para abrir no Thunderbird:")
                print(f"   thunderbird {draft_path}")
                return draft_path
            else:
                return "Erro ao salvar o arquivo de rascunho."

        except (json.JSONDecodeError, KeyError) as e:
            return f"Erro ao interpretar a resposta da IA: {e}\nResposta bruta:\n{response}"


if __name__ == "__main__":
    print("=== Assistente de E-mails ===")
    try:
        assistant = QueryAssistant()
        print("Assistente (g4f) inicializado com sucesso!\n")
    except ValueError as ve:
        print(ve)
