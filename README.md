# Leste Ferro — Website institucional

Landing page responsiva para a **Leste Ferro Metalúrgica**, em Manaus (AM).

## Tecnologias

- HTML5, CSS3 e JavaScript nativos;
- Sem Node.js, banco de dados ou etapa de compilação;
- Ícones e ilustrações técnicas vetoriais em SVG;
- Tipografias Barlow Condensed e DM Sans carregadas do Google Fonts;
- Formulário que **abre o WhatsApp** com a solicitação preenchida, sem gravar dados no site.

## Estrutura de arquivos

```
index.html
styles.css
script.js
favicon.svg
robots.txt
sitemap.xml
```

## Desenvolvimento local

Basta abrir o arquivo `index.html` no navegador, ou usar um servidor estático:

```bash
python -m http.server 8000
```

Acesse `http://localhost:8000`.

## Deploy na Hostinger

Para hospedagem Web/Cloud com suporte a HTML estático:

1. **Antes de substituir um site existente:** faça backup da pasta `public_html` e confira se o domínio está apontado para a hospedagem correta.
2. No hPanel, acesse **Websites → Gerenciar → Avançado → Git**.
3. Autorize o GitHub e selecione `CaioMigueldeSaRodrigues/Leste-Ferro`.
4. Escolha a branch `main` e diretório raiz `public_html`.
5. Faça o deploy para a pasta vazia / preparada. Se o diretório contiver arquivos, trate a migração ou limpeza com cuidado.
6. Ative SSL/HTTPS, teste domínio com e sem `www` e confirme os contatos/formulário no celular.
7. Ative auto-deploy para publicar futuras alterações no GitHub automaticamente.

Guia oficial: https://www.hostinger.com/br/support/1583302-como-implantar-fazer-o-deploy-de-um-repositorio-git-hostinger/

Também é possível enviar todos os arquivos diretamente pelo Gerenciador de Arquivos da Hostinger, na pasta `public_html`.

**Importante:** o domínio `lesteferro.com.br` já possui registros de um site anterior. O código deste repositório ainda não altera seu site em produção. Em uma migração, **não remova ou sobrescreva registros DNS de e-mail (MX, SPF, DKIM, DMARC)**.

## Comunicação e personalização

- WhatsApp / telefone: `+55 92 98421-8948`
- E-mail: `comercial@lesteferro.com`
- Instagram: https://www.instagram.com/lesteferro/
- Endereço: Rua Letra Chinesa, 329, Mauazinho, Manaus – AM

### Como editar

- **Textos e contatos:** `index.html`;
- **Paleta e layout:** `styles.css`, variáveis em `:root`;
- **Mensagem de cotação:** `script.js`.

A marca tipográfica LF usada nesta versão é uma **proposta visual provisória** e pode ser substituída pelo logotipo oficial. As ilustrações são técnicas, não fotografias reais da fábrica.

## Antes de entrar em produção

- [ ] Aprovar textos, serviços e identidade visual com a Leste Ferro;
- [ ] Substituir o logotipo provisório pelo logotipo oficial e adicionar fotos autorizadas;
- [ ] Confirmar que o número informado recebe WhatsApp;
- [ ] Testar todos os links e acessibilidade, especialmente em celulares;
- [ ] Validar URL canônica e sitemap após decidir o domínio final;
- [ ] Verificar SSL, DNS e preservação dos e-mails comerciais;
- [ ] Definir quem receberá e responderá as cotações.

## Privacidade

O formulário usa validação nativa do navegador e gera um link `wa.me`. Nenhum dado é persistido neste site. O compartilhamento ocorre quando o usuário inicia o contato no WhatsApp, sujeito às políticas dessa plataforma.

## ERP industrial
O aplicativo de gestão é separado do site estático: [erp/README.md](erp/README.md).
Use um ambiente de homologação e subdomínio exclusivo. O código institucional da raiz permanece independente.
