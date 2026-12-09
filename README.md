<p align="center">
  <img src="public/images/lojas-ai.png" alt="Lojas AI" width="160" />
</p>

<h1 align="center">Lojas AI</h1>

<p align="center">
  Plataforma SaaS de comércio digital e gestão de pedidos.
</p>

[![CI](https://github.com/dinhomendonca-spa/lojas-ai/actions/workflows/ci.yml/badge.svg?branch=fix%2Fsecurity-dependencies)](https://github.com/dinhomendonca-spa/lojas-ai/actions/runs/47577011158)
![Next.js](https://img.shields.io/badge/Next.js-16.5.0-black?logo=nextdotjs)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)
![Supabase](https://img.shields.io/badge/Supabase-3FCF8E?logo=supabase&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-4169E1?logo=postgresql&logoColor=white)
![Docker](https://img.shields.io/badge/Docker-2496ED?logo=docker&logoColor=white)

## Sobre o projeto

O Lojas AI é uma plataforma SaaS multi-tenant desenvolvida para
digitalizar a operação de pequenos negócios, oferecendo catálogo
online, gestão de produtos, controle de estoque, checkout,
acompanhamento de pedidos e integrações financeiras.

O projeto demonstra competências de desenvolvimento full stack,
arquitetura de aplicações web, segurança, bancos de dados
relacionais, integração de APIs e testes automatizados.

## Demonstração

- [Página de apresentação](https://visiteminhaloja.online/)
- [Loja de demonstração](https://visiteminhaloja.online/loja/loja-ai-demonstracao)
- [Painel administrativo](https://visiteminhaloja.online/login)
- [Portfólio do desenvolvedor](https://portfolio-profissional-gold.vercel.app/)

A demonstração utiliza informações fictícias. Não realize
pagamentos reais.

O acesso administrativo de avaliação pode ser disponibilizado
mediante solicitação.

A versão publicada pode não conter todas as melhorias
documentadas nesta revisão de desenvolvimento.

## Interface da aplicação

<p align="center">
  <img src="public/images/etapa-painel.png" alt="Painel administrativo" width="42%" />
  <img src="public/images/etapa-configuracao.png" alt="Recursos administrativos" width="42%" />
</p>

<p align="center">
  Painel do comerciante e recursos de gerenciamento da loja.
</p>

<p align="center">
  <img src="public/images/etapa-pedidos.png" alt="Gerenciamento de pedidos" width="42%" />
</p>

<p align="center">
  Gerenciamento de pedidos em tempo real, com dados fictícios para demonstração.
</p>

## Problema e solução

Pequenos comerciantes frequentemente dependem de processos
manuais para apresentar produtos, responder consultas,
organizar pedidos e acompanhar vendas.

O Lojas AI centraliza essas operações em uma plataforma
digital com vitrines individuais, painel administrativo
e fluxos de compra integrados.

## Funcionalidades

### Painel administrativo

- Cadastro, autenticação e recuperação de senha.
- Gestão de lojas, produtos e categorias.
- Personalização de temas, logotipos e banners.
- Controle de estoque.
- Configuração de horários de funcionamento.
- Configuração de entrega e retirada.
- Gestão e acompanhamento de pedidos.
- Publicação de vitrines individuais.
- Geração de QR Code.
- Controle de acesso por assinatura ou período de avaliação.

### Experiência do cliente

- Catálogo responsivo.
- Busca e filtragem de produtos.
- Carrinho de compras.
- Checkout com validação no servidor.
- Cálculo de valores e taxas de entrega.
- Acompanhamento de pedidos por token.
- Fluxos de pagamento via Pix e integração com cartão.

### Integrações

- Supabase Auth.
- PostgreSQL.
- Supabase Storage.
- Mercado Pago.
- Asaas.

As integrações financeiras dependem de credenciais e
configurações específicas. Os pagamentos por cartão e a
reconciliação automática permanecem desabilitados no
ambiente local de desenvolvimento por padrão.

## Stack tecnológica

| Camada | Tecnologia |
|---|---|
| Front-end | React 19, TypeScript, Tailwind CSS |
| Full stack | Next.js 16.5.0, App Router |
| Banco de dados | PostgreSQL |
| Autenticação | Supabase Auth |
| Armazenamento | Supabase Storage |
| Pagamentos | Mercado Pago e Asaas |
| Ambiente local | Docker e Supabase CLI |
| Testes | Node.js Test Runner |
| Qualidade | ESLint e TypeScript |
| Integração contínua | GitHub Actions |
| Hospedagem | Vercel |
| Versionamento | Git e GitHub |

## Arquitetura

```mermaid
flowchart TD
    A[Cliente] --> B[Vitrine responsiva]
    C[Lojista] --> D[Painel administrativo]
    B --> E[Next.js App Router]
    D --> E
    E --> F[API Routes]
    E --> G[Supabase Auth]
    F --> H[PostgreSQL]
    E --> I[Supabase Storage]
    F --> J[Mercado Pago]
    F --> K[Asaas]
    J --> L[Webhook]
    L --> F
    M[Agendador externo] -.-> N[Endpoint interno de reconciliacao]
    N --> H
    N --> J
```

A aplicação utiliza rotas públicas para a experiência
de compra e rotas administrativas para a gestão das lojas.

As operações financeiras sensíveis são executadas no
servidor, enquanto funções PostgreSQL são utilizadas
para validações transacionais e controle de concorrência.

O agendador externo está preparado, mas sua ativação
em produção permanece pendente.

## Segurança e isolamento de dados

A revisão de segurança inclui:

- Row Level Security (RLS).
- Controle de acesso por loja e perfil.
- Restrições de privilégios no PostgreSQL.
- Operações financeiras restritas ao servidor.
- Validação de valores e produtos no banco de dados.
- Políticas de armazenamento de imagens por loja.
- Proteção de credenciais financeiras.
- Validação de assinaturas de webhook.
- Tokens para acompanhamento público de pedidos.
- Autenticação do endpoint interno de reconciliação.
- Inspeção preliminar de credenciais no código e histórico.

Credenciais privadas não devem ser armazenadas no
repositório nem expostas ao navegador.

## Arquitetura financeira

### Idempotência

Os fluxos de criação de pedidos e cobrança utilizam
identificadores de idempotência e restrições no banco
para reduzir o risco de duplicidade.

### Concorrência

Funções transacionais do PostgreSQL utilizam bloqueios
para controlar operações simultâneas sobre tentativas
de pagamento.

### Reconciliação

Quando o resultado de uma cobrança não pode ser
confirmado imediatamente, o sistema pode consultar
novamente o provedor financeiro.

O mecanismo implementado contempla:

- Reserva exclusiva de tentativas de pagamento.
- Identificação individual de reservas.
- Expiração de bloqueios.
- Intervalos progressivos entre novas consultas.
- Validação da conta e do contexto financeiro.
- Finalização transacional.
- Encaminhamento de casos inconclusivos para revisão manual.

```mermaid
flowchart TD
    A[Pedido] --> B[Tentativa de pagamento]
    B --> C[Provedor financeiro]
    C --> D{Resultado confirmado?}
    D -->|Sim| E[Validacao financeira]
    D -->|Nao| F[Estado indefinido]
    F --> G[Reserva exclusiva]
    G --> H[Consulta ao provedor]
    H --> I{Resultado conclusivo?}
    I -->|Sim| E
    I -->|Nao| J[Nova consulta ou revisao manual]
    E --> K[Atualizacao transacional]
```

A integração real com o provedor e os cenários de
pagamento em sandbox ainda precisam de validação
completa.

## Qualidade e evidências de validação

Resultados registrados durante o desenvolvimento local:

| Verificação | Resultado |
|---|---|
| Migrations aplicadas localmente | 23 |
| Testes unitários financeiros | 116 aprovados |
| Testes SQL e de concorrência | 116 verificações aprovadas |
| Testes funcionais | 8 verificações aprovadas |
| Testes HTTP | 46 verificações aprovadas |
| ESLint | Aprovado |
| TypeScript | Aprovado |
| Build de produção | Aprovado |
| npm audit | 0 vulnerabilidades reportadas na última execução |

Foram acumuladas 286 verificações aprovadas durante
o desenvolvimento. Esse número não representa uma
medição percentual da cobertura de código.

Os 116 testes unitários financeiros são reproduzíveis
por meio do comando:

```bash
npm run test:financeiro
```

Os demais resultados incluem verificações locais,
scripts SQL, testes HTTP e cenários manuais realizados
durante o desenvolvimento.

### Integração contínua

O workflow `.github/workflows/ci.yml` foi preparado
para automatizar:

1. Instalação das dependências.
2. Validação ESLint.
3. Verificação TypeScript.
4. Testes financeiros.
5. Auditoria de dependências.
6. Build de produção.

A primeira execução remota do pipeline foi aprovada em 41 segundos, com todas as verificações concluídas com sucesso.

## Organização do repositório

```text
lojas-ai/
├── .github/
│   └── workflows/          Integracao continua
├── public/                 Recursos estaticos
├── src/
│   ├── app/
│   │   ├── admin/          Painel administrativo
│   │   ├── api/            APIs do servidor
│   │   ├── loja/           Vitrines e checkout
│   │   └── pedido/         Acompanhamento de pedidos
│   ├── components/         Componentes reutilizaveis
│   ├── context/            Gerenciamento de estado
│   └── lib/                Regras e integracoes
│       ├── mercadopago/    Modulos financeiros
│       └── pedidos/        Operacoes de pedidos
├── supabase/
│   └── migrations/         Versionamento do banco
├── tests/                  Testes automatizados
└── README.md
```

## Executar localmente

> **Disponibilidade do banco de dados:** as 23 migrations
> foram desenvolvidas e validadas no ambiente local.
> Sua publicação está pendente de revisão das estruturas
> herdadas de um banco compartilhado.
> Nesta revisão, o código e os testes unitários estão
> disponíveis, mas o provisionamento completo do banco
> ainda não é reproduzível exclusivamente pelo repositório.


### Pré-requisitos

- Git.
- Node.js e npm.
- Docker.
- Supabase CLI.

Ambiente utilizado na última validação:

- Node.js 26.13.1.
- npm 11.20.0.

### 1. Clonar o projeto

```bash
git clone https://github.com/dinhomendonca-spa/lojas-ai.git
cd lojas-ai
npm ci
```

### 2. Iniciar o Supabase local

Com o Docker em execução:

```bash
npx supabase start
```

Caso os serviços opcionais de observabilidade apresentem
problemas no Docker Desktop:

```bash
npx supabase start -x vector,logflare
```

Consulte os endereços e as credenciais locais:

```bash
npx supabase status
```

As migrations locais permitem reconstruir a estrutura utilizada durante o desenvolvimento, mas ainda nao estao disponiveis nesta revisao do repositorio.

A migration inicial ainda contém estruturas herdadas
de um banco compartilhado. Sua separação definitiva
está prevista para uma revisão futura.

Não execute as migrations de desenvolvimento diretamente
sobre um banco de produção existente.

### 3. Configurar o ambiente

Crie um arquivo `.env.local` na raiz do projeto.

```env
NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321
NEXT_PUBLIC_SUPABASE_ANON_KEY=
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=
SUPABASE_SERVICE_ROLE_KEY=

ASAAS_API_URL=
ASAAS_API_KEY=

MERCADO_PAGO_WEBHOOK_SECRET=
CRON_SECRET=

MERCADO_PAGO_CARTAO_HABILITADO=false
MERCADO_PAGO_CARTAO_PRODUCAO=false
MERCADO_PAGO_WEBHOOK_PRODUCAO=false
MERCADO_PAGO_RECONCILIACAO_HABILITADA=false
MERCADO_PAGO_RECONCILIACAO_PRODUCAO=false
```

Preencha as chaves do Supabase com os valores fornecidos
pela instância local.

As credenciais financeiras são necessárias somente para
os respectivos fluxos de integração.

Nunca compartilhe a chave de service role, tokens
financeiros ou segredos de webhook.

### 4. Iniciar a aplicação

```bash
npm run dev -- --hostname 127.0.0.1
```

Acesse:

http://127.0.0.1:3000

### 5. Executar verificações

```bash
npx eslint .
npx tsc --noEmit
npm run test:financeiro
npm audit
npm run build
```

## Status e próximos passos

- Manter a integração contínua nas próximas alterações.
- Concluir testes financeiros em sandbox.
- Automatizar testes de integração com PostgreSQL.
- Ampliar os testes de interface e checkout.
- Separar estruturas herdadas do banco compartilhado.
- Validar a ativação do agendador de reconciliação.
- Medir cobertura de testes e desempenho.
- Adicionar evidências visuais da aplicação.

## Autor

**Jadson Freire de Mendonça**

Bacharel em Sistemas de Informação e desenvolvedor
com foco em aplicações full stack, APIs, bancos de
dados relacionais e soluções SaaS.

- [Portfólio profissional](https://portfolio-profissional-gold.vercel.app/)
- [GitHub](https://github.com/dinhomendonca-spa)
- [LinkedIn](https://www.linkedin.com/in/jadson-mendonca/)

---

Projeto autoral desenvolvido para demonstrar competências
práticas em engenharia de software e desenvolvimento
de aplicações web.