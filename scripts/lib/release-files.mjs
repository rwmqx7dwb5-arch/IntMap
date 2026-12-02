// Compare the two public release files without CI, Git, or deployment credentials.
export const CONTRACT_FILE = 'release-contract.json';
export const BUILD_INFO_FILE = 'build-info.json';

/** 契約の内部整合: クライアントが叩く関数は、同じ commit が配備する名簿に無ければならない。 */
export const contractProblems = (c) => {
  const have = new Set(c.server.roster);
  return c.server.clientRequires.filter((n) => !have.has(n)).map((n) => `client calls functions/v1/${n}, which supabase/functions does not declare`);
};

const isSha = (sha) => typeof sha === 'string' && /^[a-f0-9]{40}$/.test(sha);
const functionName = /^[a-z][a-z0-9-]*$/;
const functionList = (names) => Array.isArray(names) && names.every((name) => typeof name === 'string' && functionName.test(name));

export const verifyReleaseFiles = (contract, build, expectedSha) => {
  const server = contract?.server;
  if (contract?.schema !== 1 || !isSha(contract.sha) || !server ||
      (server.head !== null && !isSha(server.head)) ||
      (server.migrationHead !== null && !(typeof server.migrationHead === 'string' && /^\d{14}$/.test(server.migrationHead))) ||
      !functionList(server.roster) || !functionList(server.clientRequires)) {
    throw new Error(`invalid ${CONTRACT_FILE}`);
  }
  if (!build || !isSha(build.sha)) throw new Error('invalid build-info.json SHA');
  if (contract.sha !== build.sha) throw new Error(`${CONTRACT_FILE} names ${contract.sha} but build-info.json names ${build.sha}`);
  if (expectedSha && contract.sha !== expectedSha) throw new Error(`published SHA ${contract.sha} differs from expected ${expectedSha}`);
  const problems = contractProblems(contract);
  if (problems.length) throw new Error(problems.join(', '));
  return contract;
};
