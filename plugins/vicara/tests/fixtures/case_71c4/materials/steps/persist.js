// 記録を書く
function persist(store, result) {
  return {
    collected: result.count,
    declared: store.declared,
    stall_count: result.stalls,
    scroll_rounds: result.rounds,
    status: 'OK',
  };
}
