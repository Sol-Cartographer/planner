import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { after, afterEach, before, beforeEach, describe, it } from 'node:test';

const IOS = resolve(import.meta.dirname, '../../ios');
const SIGNING = 'ios/signing.xcconfig';
const PROFILES = 'Library/Developer/Xcode/UserData/Provisioning Profiles';

/** Stands in for Apple's tools and the build. When `fails` has a file named by a part of the call, it says that and fails, once. */
const TOOL = `#!/bin/bash
call="\${0##*/} $*"
echo "$call" >>calls.txt
for words in fails/*; do
  case "$call" in *"\${words#fails/}"*) cat "$words"; rm "$words"; exit 1 ;; esac
done
products=build/ios/xcode/Build/Products/Debug-iphoneos
case "$call" in
  *"list devices"*) cat devices.json ;;
  "defaults export"*) cat settings.json ;;
  "build.sh"*) mkdir -p $products && cp -R signed $products/Focus.app ;;
  "security cms"*) cat "\${@: -1}" ;;
esac
`;

let tools: string;
let room: string;

const read = (path: string) => readFileSync(join(room, path), 'utf8');

function write(path: string, text: string): void {
  mkdirSync(dirname(join(room, path)), { recursive: true });
  writeFileSync(join(room, path), text);
}

/** One on a cable that trusts this Mac, but for what is said about its connection. */
const iPhone = (udid: string, connection = {}) => ({
  hardware: { productType: 'iPhone18,1', udid },
  connection: { transportType: 'wired', pairingState: 'paired', state: 'disconnected', ...connection },
});

function connected(...phones: ReturnType<typeof iPhone>[]): void {
  write('devices.json', JSON.stringify({ result: { devices: phones.map((properties) => ({ properties })) } }));
}

function teams(names: Record<string, string>): void {
  const account = Object.entries(names).map(([teamID, teamName]) => ({ teamID, teamName }));
  write('settings.json', JSON.stringify({ IDEProvisioningTeamByIdentifier: { account } }));
}

const fails = (call: string, words: string) => write(`fails/${call}`, words);

function run(...team: string[]): { status: number | null; said: string } {
  const env = { ...process.env, HOME: room, TZ: 'UTC', PATH: `${tools}:${process.env['PATH']}` };
  const { status, stdout, stderr } = spawnSync(join(room, 'ios/phone.sh'), team, { env, encoding: 'utf8' });
  return { status, said: stdout + stderr };
}

before(() => {
  tools = mkdtempSync(join(tmpdir(), 'focus-tools-'));
  writeFileSync(join(tools, 'build.sh'), TOOL, { mode: 0o755 });
  for (const name of ['xcodebuild', 'xcrun', 'defaults', 'security']) symlinkSync('build.sh', join(tools, name));
});

after(() => rmSync(tools, { recursive: true }));

beforeEach(() => {
  room = mkdtempSync(join(tmpdir(), 'focus-phone-'));
  mkdirSync(join(room, 'ios'));
  for (const name of ['phone.sh', 'xcode.sh', 'shared']) symlinkSync(join(IOS, name), join(room, 'ios', name));
  symlinkSync(join(tools, 'build.sh'), join(room, 'ios/build.sh'));
  write('signed/embedded.mobileprovision', '{"ExpirationDate":"2027-01-04T15:12:33Z"}');
  write('signed/PlugIns/FocusWidget.appex/embedded.mobileprovision', '{"ExpirationDate":"2027-01-04T15:09:00Z"}');
  connected(iPhone('MINE'));
  teams({ ABCDE12345: 'Jane Doe (Personal Team)' });
});

afterEach(() => rmSync(room, { recursive: true }));

describe('ios/phone.sh', { skip: process.platform !== 'darwin' && 'It takes a Mac.' }, () => {
  it('signs with the only team there is, under an id that no other team can have', () => {
    assert.equal(run().status, 0);
    assert.equal(read(SIGNING), 'DEVELOPMENT_TEAM = ABCDE12345\nFOCUS_ID = io.github.sol-cartographer.focus.ABCDE12345\n');
  });

  it('says until when Focus opens, which is until the first of its two profiles ends', () => {
    assert.match(run().said, /opens until Monday, 4 January 2027 at 15:09\./);
  });

  const stops: [string, RegExp, () => void][] = [
    ['no iPhone is within reach', /^Connect your iPhone/, () => {
      connected(iPhone('SIMULATED', { transportType: 'sameMachine' }), iPhone('AWAY', { state: 'unavailable' }));
    }],
    ['there are two', /^Connect only the iPhone/, () => connected(iPhone('MINE'), iPhone('YOURS'))],
    ['the iPhone does not trust this Mac', /^Tap Trust and run this again/m, () => {
      connected(iPhone('MINE', { pairingState: 'unpaired' }));
      fails('manage pair', '');
    }],
    ['Developer Mode is off', /^Turn on Settings > Privacy & Security > Developer Mode/m, () => {
      fails('ddiServices', 'Developer mode is not enabled on device (kAMDMobileImageMounterDiskImageRestricted)');
    }],
    ['the iPhone is locked', /^Unlock the iPhone/m, () => {
      fails('ddiServices', 'kAMDMobileImageMounterDeviceLocked: The device is locked.');
    }],
    ['nobody is signed in to Xcode', /^In Xcode, sign in/m, () => {
      teams({});
      fails('DEVELOPMENT_TEAM=none', 'error: No Accounts: Add a new account in Accounts settings.');
    }],
    ['Xcode does not say which teams there are', /pick your name under Team/, () => {
      teams({});
      fails('DEVELOPMENT_TEAM=none', 'error: No Account for Team "none".');
    }],
    ['the iPhone does not trust the developer', /VPN & Device Management/, () => {
      fails('process launch', 'its profile has not been explicitly trusted by the user.');
    }],
  ];
  for (const [when, sentence, happens] of stops) {
    it(`says what to do when ${when}`, () => {
      happens();
      const { status, said } = run();
      assert.equal(status, 1);
      assert.match(said, sentence);
    });
  }

  it('offers a line to copy for each team, and signs with the one that is named', () => {
    teams({ ABCDE12345: 'Jane Doe (Personal Team)', FGHIJ67890: 'Acme' });
    assert.ok(run().said.endsWith(':\n  npm run phone -- Jane\\ Doe\\ \\(Personal\\ Team\\)\n  npm run phone -- Acme\n'));
    run('Acme');
    assert.match(read(SIGNING), /^DEVELOPMENT_TEAM = FGHIJ67890$/m);
  });

  it('has Xcode look up the teams when it has not done so yet', () => {
    fails('defaults export', '');
    fails('DEVELOPMENT_TEAM=none', 'error: No Account for Team "none".');
    assert.equal(run().status, 0);
  });

  it('takes the team that was picked in the project', () => {
    write('ios/Focus.xcodeproj/project.pbxproj', '\t\t\t\tDEVELOPMENT_TEAM = KLMNO12345;\n');
    run();
    assert.match(read(SIGNING), /^DEVELOPMENT_TEAM = KLMNO12345$/m);
  });

  it('throws its old profiles away and says so, and none of another app', () => {
    write(`${PROFILES}/old.mobileprovision`, 'ABCDE12345.io.github.sol-cartographer.focus.ABCDE12345.widget');
    write(`${PROFILES}/other.mobileprovision`, 'ABCDE12345.com.example.other');
    assert.match(run().said, /^Threw away the old signing profiles/m);
    assert.deepEqual(readdirSync(join(room, PROFILES)), ['other.mobileprovision']);
    assert.doesNotMatch(run().said, /Threw away/);
  });

  it('goes to the iPhone on the cable when there is another in the network', () => {
    connected(iPhone('YOURS', { transportType: 'localNetwork' }), iPhone('MINE', { transportType: 'localNetwork' }), iPhone('MINE'));
    run();
    assert.match(read('calls.txt'), /^build\.sh -destination id=MINE /m);
  });

  it('tries once more when the connection was gone after the build', () => {
    fails('install app', 'ERROR: A connection to this device could not be established.');
    assert.equal(run().status, 0);
  });
});
