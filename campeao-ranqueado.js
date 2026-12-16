/* Campeão Ranqueado vigente da BBR.
   Para transferir o título no fim de uma temporada, troque SOMENTE
   nome e tag abaixo — rankings, perfil e exportação leem daqui.
   Detentor atual: Sae Itoshi, campeão da temporada 51 (encerrada em
   16/12/2026), com o título durante toda a temporada seguinte. */
window.BBR_RANKED_CHAMPION = {
  name: 'Sae Itoshi 🇯🇵',
  tag: '#2VYR9Q092'
};
window.BBR_isRankedChampion = tag =>
  String(tag || '').replace('#', '').toUpperCase() ===
  window.BBR_RANKED_CHAMPION.tag.replace('#', '').toUpperCase();
