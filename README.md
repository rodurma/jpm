# Jet Propulsion Manager

Jogo em Phaser 4 onde você **programa** os dois motores de uma nave retangular para
decolar de uma plataforma e pousar em segurança na outra.

- **Motor 1** fica à esquerda e **Motor 2** à direita. Ligar só um gira a nave.
- O programa é uma lista de passos, por exemplo:
  ```
  Motor 1 e Motor 2 ligados por 4500 ms
  Motor 1 ligado por 100 ms
  Motores desligados por 800 ms
  ```
- Aperte **Play** para ver o resultado. A física (Matter.js) roda em passo fixo de 5 ms,
  então o mesmo programa sempre dá o mesmo voo.
- O combustível é limitado por fase.

## Rodar localmente

```bash
npm install
npm run dev
```

## Balancear

Tudo fica em [`src/config.js`](src/config.js): gravidade, força dos motores, critérios de pouso
seguro e, em cada fase, o combustível (`fuel`, em motor-segundos) e a posição das plataformas e rochas.

## Deploy

Todo push na `main` publica no GitHub Pages pelo workflow `.github/workflows/deploy.yml`.
Em *Settings → Pages*, a fonte precisa estar como **GitHub Actions**.
