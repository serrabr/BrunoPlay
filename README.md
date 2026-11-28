# BrunoPlay

Site de catálogo de filmes com busca, filtros e player integrado. O catálogo é carregado automaticamente do arquivo M3U do repositório **Brunocanais**.

## Fonte da lista

`https://raw.githubusercontent.com/bruno084i-cyber/Brunocanais/main/BRUNOFILMES.M3U`

Quando o arquivo `BRUNOFILMES.M3U` for atualizado no repositório de origem, o BrunoPlay buscará a lista atualizada ao abrir o site.

## Publicar com GitHub Pages

1. Abra **Settings** neste repositório.
2. Entre em **Pages**.
3. Em **Build and deployment**, escolha **Deploy from a branch**.
4. Selecione a branch **main** e a pasta **/(root)**.
5. Clique em **Save**.

Depois que o GitHub concluir a publicação, o site ficará disponível em:

`https://bruno084i-cyber.github.io/BrunoPlay/`

## Observação sobre reprodução

O player reproduz formatos compatíveis com o navegador, como MP4, desde que o servidor de origem permita acesso externo (CORS) e reprodução incorporada. O BrunoPlay não hospeda nem altera os vídeos; apenas lê os endereços presentes na lista M3U.