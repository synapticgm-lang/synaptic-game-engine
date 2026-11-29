import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { nextNewGameWizardClick } from './newGameWizard.mjs';

const characterSetup = `2 · Character / Origin
Quick start
Name
Emma
Ralph
Juliana
Gender
Ask each story
Woman
Man
Non-binary
Folk
Human
Elf
Dwarf
Halfling
Class / role
Fighter
Rogue
Cleric
Wizard
Look
Decide in play
Back
Cancel
Begin Journey`;

describe('New Game wizard clicks (brief 32 Character Setup)', () => {
  it('Character Setup with Quick start is completed via Quick start, not a skipped Begin Journey', () => {
    assert.equal(nextNewGameWizardClick(characterSetup), 'Quick start');
  });

  it('does not pick Continue Journey from hub text when only the modal is passed', () => {
    assert.notEqual(nextNewGameWizardClick(characterSetup), 'Continue Journey');
  });

  it('earlier wizard steps use Continue', () => {
    assert.equal(nextNewGameWizardClick('Narrator / presentation\nBack\nCancel\nContinue'), 'Continue');
  });

  it('Begin Journey is used when Quick start is not on the step', () => {
    assert.equal(nextNewGameWizardClick('2 · Character / Origin\nBack\nCancel\nBegin Journey'), 'Begin Journey');
  });

  it('Someone new this time is answered when that choice is shown', () => {
    assert.equal(nextNewGameWizardClick('Someone new this time\nUse my usual self'), 'Someone new this time');
  });

  it('empty modal has no click', () => {
    assert.equal(nextNewGameWizardClick(''), null);
  });
});
