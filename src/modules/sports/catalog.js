const SPORT_CATALOG = Object.freeze([
  { id: 1, code:"football", name:"Football", scoringModel:"period-score", active:true },
  { id: 2, code:"basketball", name:"Basketball", scoringModel:"period-score", active:true },
  { id: 3, code:"tennis", name:"Tennis", scoringModel:"sets-games", active:true },
  { id: 4, code:"cricket", name:"Cricket", scoringModel:"innings", active:true },
  { id: 5, code:"baseball", name:"Baseball", scoringModel:"innings", active:true },
  { id: 6, code:"hockey", name:"Hockey", scoringModel:"period-score", active:true },
  { id: 7, code:"rugby", name:"Rugby", scoringModel:"period-score", active:true },
  { id: 8, code:"volleyball", name:"Volleyball", scoringModel:"sets-points", active:true },
  { id: 9, code:"motorsport", name:"Motorsport", scoringModel:"classification", active:true }
]);
function getSport(code) {
  const value = String(code ?? '').toLowerCase();
  return SPORT_CATALOG.find(sport => sport.code === value || String(sport.id) === value) ?? null;
}
module.exports = { SPORT_CATALOG, getSport };