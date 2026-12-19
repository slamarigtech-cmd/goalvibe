const SPORT_CATALOG = Object.freeze([
  { code:"football", name:"Football", scoringModel:"period-score", active:true },
  { code:"basketball", name:"Basketball", scoringModel:"period-score", active:true },
  { code:"tennis", name:"Tennis", scoringModel:"sets-games", active:true },
  { code:"cricket", name:"Cricket", scoringModel:"innings", active:true },
  { code:"baseball", name:"Baseball", scoringModel:"innings", active:true },
  { code:"hockey", name:"Hockey", scoringModel:"period-score", active:true },
  { code:"rugby", name:"Rugby", scoringModel:"period-score", active:true },
  { code:"volleyball", name:"Volleyball", scoringModel:"sets-points", active:true },
  { code:"motorsport", name:"Motorsport", scoringModel:"classification", active:true }
]);
function getSport(code) { return SPORT_CATALOG.find(sport => sport.code === String(code).toLowerCase()) ?? null; }
module.exports = { SPORT_CATALOG, getSport };