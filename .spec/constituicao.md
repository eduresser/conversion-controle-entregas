# Constituição — v1.1.0

## P-001 [DEVE] Todo requisito estratégico tem prova executável

Nenhuma feature é declarada pronta sem o audit em modo CI sair limpo (exit 0), garantindo que cada critério de aceite da especificação esteja coberto e aprovado por um teste automatizado real.

- verificação(gate): intrínseca ao audit

## P-002 [DEVE] Isolamento estrito de dados por cliente

Um usuário autenticado com perfil de cliente jamais visualiza, aprova ou solicita ajuste em entregas pertencentes a outro cliente.

- verificação(teste): @principle:P-002

## P-003 [RECOMENDADO] Segredos nunca fixos no código

Chaves de assinatura, senhas de produção e strings sensíveis de conexão vêm de variáveis de ambiente, nunca fixas em código de aplicação.

- verificação(proibido): `(SECRET_KEY|API_KEY)\s*=\s*['"][^'"]{16,}` em `backend/app/**/*.py`
