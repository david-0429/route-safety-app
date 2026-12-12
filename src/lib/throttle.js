/** 공개 서버 이용 규칙(초당 1건)을 지키기 위해 호출 간격을 벌려 줌 */
export function throttle(minMs) {
  let chain = Promise.resolve();
  let last = 0;
  return (fn) => {
    const run = chain.then(async () => {
      const wait = Math.max(0, last + minMs - Date.now());
      if (wait) await new Promise((r) => setTimeout(r, wait));
      last = Date.now();
      return fn();
    });
    chain = run.catch(() => {});
    return run;
  };
}
