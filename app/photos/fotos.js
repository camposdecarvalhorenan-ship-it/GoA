/* Fotos das plataformas. Uma entrada por Complex ID (o número que aparece na ficha do ativo).

   A) Foto fixa (aparece na ficha com data e fonte):
      1) Salve a imagem nesta pasta (ex.: photos/24080.jpg).
      2) Crie/edite a entrada: "24080": {f: "photos/24080.jpg", d: "2024-05", src: "Fonte/crédito", url: "https://..."}
         f = arquivo ou URL da imagem | d = data da foto (AAAA-MM ou AAAA) | src = fonte/crédito | url = página de origem (opcional)

   B) Páginas candidatas (cand): links para páginas que podem ter imagens do ativo.
      Foram achadas por busca na web em dez/2026 e NÃO foram verificadas uma a uma. Datas = ano da matéria, não de foto atual.
      Quando escolher uma foto, acrescente f/d/src na mesma entrada: a ficha passa a mostrar a imagem. */
window.PHOTOS = {
  "33039": {f: "photos/33039.jpg", d: "cerca de 2000, topside em construção (não é foto atual)", src: "Offshore Technology", url: "https://www.offshore-technology.com/projects/baldpate/", cand: [{t: "Offshore Technology: Baldpate (legenda: plataforma no Golfo; sem data)", u: "https://www.offshore-technology.com/projects/baldpate/"}]},
  "70012": {f: "photos/70012.jpg", d: "cerca de 2000, topside rebocado em barcaça (não é foto atual)", src: "Offshore Technology", url: "https://www.offshore-technology.com/projects/petronius/", cand: [{t: "Offshore Technology: Petronius (imagens do projeto; sem data)", u: "https://www.offshore-technology.com/projects/petronius/"}, {t: "SkyscraperPage: Petronius", u: "https://skyscraperpage.com/b23522"}]},
  "2498": {cand: [{t: "Offshore Engineer, abr/mai 2014: Gulfstar 1 (fotos creditadas à Williams Partners; instalação)", u: "https://magazines.marinelink.com/Magazines/OffshoreEngineer/201404/page/50"}]},
  "24080": {cand: [{t: "Maritime Reporter, abr/1994: Auger (foto da instalação)", u: "https://magazines.marinelink.com/Magazines/MaritimeReporter/199404/page/18"}]},
  "27056": {cand: [{t: "OGJ: Enchilada (foto creditada a Ken Glaser; período da instalação, 1997)", u: "https://ogj.com/home/article/17242431/enchilada-platform-anchors-offshore-louisiana-transportation-network"}]},
  "90014": {cand: [{t: "OGJ: Enchilada, hub que recebe a produção de Salsa (foto de Enchilada, não de Salsa)", u: "https://ogj.com/home/article/17242431/enchilada-platform-anchors-offshore-louisiana-transportation-network"}]},
  "24129": {cand: [{t: "AOGR: Lobster (legenda: plataforma Lobster em Ewing Bank 873; só a legenda foi vista)", u: "https://www.aogr.com/magazine/editors-choice/independents-targeting-shelf-deep-water-prospects-in-quest-to-create-value"}, {t: "MarineLink: Lobster/Oyster (EW873)", u: "https://ports.marinelink.com/oilrigs/rig/lobsteroyster-ew873--talos"}]},
  "22178": {cand: [{t: "MarineLink: Cognac (MC194); foto não confirmada", u: "https://ports.marinelink.com/oilrigs/rig/cognac-mc194--talos"}]},
};
