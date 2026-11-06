import { resolve } from 'node:path';
import Mocha from 'mocha';

/** Entry point VS Code calls inside the extension host (`extensionTestsPath`). */
export function run(): Promise<void> {
  const mocha = new Mocha({ ui: 'bdd', color: true, timeout: 30000 });
  mocha.addFile(resolve(__dirname, 'activation.test.cjs'));
  return new Promise((ok, fail) => {
    mocha.run((failures) => (failures > 0 ? fail(new Error(`${failures} e2e test(s) failed`)) : ok()));
  });
}
