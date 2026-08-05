import sys
from query_assistant import QueryAssistant

def print_menu():
    print("\n" + "="*40)
    print("🤖 ASSISTENTE DE E-MAIL INTELIGENTE")
    print("="*40)
    print("1. Fazer uma pergunta sobre minha caixa de entrada")
    print("2. Pedir para a IA redigir uma resposta (Rascunho)")
    print("3. Sair")
    print("="*40)

def main():
    try:
        assistant = QueryAssistant()
    except Exception as e:
        print(f"\n❌ Erro ao iniciar o assistente: {e}")
        print("Certifique-se de que a OPENAI_API_KEY está correta no arquivo .env")
        return

    while True:
        print_menu()
        escolha = input("\nEscolha uma opção (1-3): ")

        if escolha == '1':
            pergunta = input("\nO que você quer saber sobre seus e-mails? \n> ")
            print("\nCarregando...")
            resposta = assistant.ask(pergunta)
            print("\n📝 RESPOSTA DA IA:")
            print("-" * 40)
            print(resposta)
            print("-" * 40)
            
        elif escolha == '2':
            instrucao = input("\nQual e-mail devo responder e o que devo dizer? \n> ")
            print("\nCarregando e gerando rascunho...")
            resultado = assistant.draft_reply(instrucao)
            # O próprio método já imprime onde o arquivo foi salvo

        elif escolha == '3':
            print("\nEncerrando o assistente. Até logo!")
            break
        else:
            print("\nOpção inválida. Tente novamente.")

if __name__ == "__main__":
    main()
