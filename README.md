# Cartas entre nós

Site particular de cartas para Maria Luisa e Evelyn, feito com HTML, Tailwind CSS, JavaScript, PHP e MySQL.

## Colocar no InfinityFree

1. No painel do InfinityFree, crie um banco MySQL em **MySQL Databases**.
2. Anote o host MySQL, nome do banco, usuário e senha.
3. Se `config.php` não existir, faça uma cópia de `config.example.php` com esse nome. Depois abra `config.php` e substitua os quatro valores pelos dados reais do banco.
4. Envie **todo o conteúdo desta pasta** para a pasta `htdocs` da hospedagem. Via FileZilla costuma ser mais simples.
5. Abra o endereço do site. As tabelas e os dois perfis serão criados automaticamente no primeiro acesso.

Se o host não permitir a criação automática das tabelas, abra o phpMyAdmin, importe `database.sql` e visite o site novamente.

## Colocar as fotos de vocês

Salve as duas fotos dentro da pasta `assets` com estes nomes exatos:

- `avatar-maria.jpg`
- `avatar-evelyn.jpg`

As imagens podem ser quadradas; o site faz o recorte redondo. Enquanto elas não existem, aparecem as iniciais M e E.

## Perfis iniciais

- Maria Luisa: senha `0303`
- Evelyn: senha `1008`

As senhas são verificadas no servidor e salvas no banco somente como hash.

## GitHub

O GitHub serve para guardar o código. Antes de publicar um repositório, confirme que `config.php` não foi adicionado: ele contém a senha do banco. O arquivo seguro para mostrar como exemplo é `config.example.php`.

O GitHub Pages sozinho não executa PHP nem MySQL, então ele não substitui a hospedagem do InfinityFree para este projeto.
