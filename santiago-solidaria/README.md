# Santiago Solidária — versão inicial

## Como executar
1. Baixe e extraia `santiago-solidaria.zip`.
2. Abra a pasta no VS Code.
3. Abra `index.html` no navegador. Recomendado: usar a extensão **Live Server** do VS Code.
4. É necessário estar conectado à internet para carregar fontes, ícones e os mapas do OpenStreetMap.

## O que já funciona
- Landing page responsiva.
- Cadastro e login demonstrativos.
- Criação de pedidos com categorias e descrição.
- Seleção da localização clicando no mapa de Santiago.
- Painel com contadores, mapa e pedidos recentes.
- Área de voluntário com atualização de status.
- Botões de ligação para serviços de emergência.

## Limitações importantes desta versão
Esta é uma **demonstração front-end**. Os dados ficam no `localStorage` do navegador e não são compartilhados entre computadores ou celulares. A senha também fica armazenada localmente sem proteção: use apenas dados fictícios para testar. Não publique esta versão como sistema real.

Para uma implantação real, a próxima etapa é integrar Firebase Authentication e Firestore, aplicar regras de acesso por função, proteger dados pessoais e validar os contatos oficiais de emergência do município. O número 199 é o contato nacional da Defesa Civil, mas a disponibilidade/encaminhamento local deve ser confirmada antes de uma publicação oficial.

## Arquivos
- `index.html`: páginas e estrutura.
- `style.css`: identidade visual e responsividade.
- `app.js`: navegação, cadastro demonstrativo, pedidos e mapas.
