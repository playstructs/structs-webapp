import {DTest, DTestSuite} from "../framework/DTestFramework";
import {RichText} from "../util/RichText";
import {hasCopy, registerCopy, t} from "../i18n/Copy";

export class RichTextTest extends DTestSuite {

  constructor() {
    super('RichTextTest');
  }

  renderTest = new DTest('renderTest', function(params) {
    this.assertEquals(RichText.render(params.text, params.vars ?? {}), params.expected);
  }, () => [
    {
      text: '**New Objective:** Deploy an Extractor.',
      expected: '<span class="sui-text-neutral-primary">New Objective:</span> Deploy an Extractor.',
    },
    {
      text: 'Deploy [[Planetary Structs]] to harvest resources.',
      expected: 'Deploy <span class="sui-text-accent">Planetary Structs</span> to harvest resources.',
    },
    {
      text: 'Select the {icon:png:objectives} **Objectives Menu**.',
      expected: 'Select the <i class="sui-icon sui-icon-objectives rich-text-icon"></i> <span class="sui-text-neutral-primary">Objectives Menu</span>.',
    },
    {
      text: 'Use {icon:ballistic-weapon} Ballistic Weapons.',
      expected: 'Use <i class="sui-icon-sm icon-ballistic-weapon rich-text-icon"></i> Ballistic Weapons.',
    },
    {
      text: 'Fleet has arrived at {planet}.',
      vars: {planet: 'Hoag <b>**IV**</b>'},
      expected: 'Fleet has arrived at Hoag &lt;b&gt;**IV**&lt;/b&gt;.',
    },
    {
      text: 'An unknown {name} stays as written.',
      expected: 'An unknown {name} stays as written.',
    },
    {
      text: '<script>alert(1)</script> & "quotes"',
      expected: '&lt;script&gt;alert(1)&lt;/script&gt; &amp; &quot;quotes&quot;',
    },
  ]);

  paragraphsTest = new DTest('paragraphsTest', function() {
    this.assertEquals(
      RichText.renderParagraphs('First **one**.\n\n  \nSecond.\n'),
      '<p>First <span class="sui-text-neutral-primary">one</span>.</p><p>Second.</p>'
    );
  });

  termTooltipTest = new DTest('termTooltipTest', function() {
    this.assertEquals(
      RichText.render('A [[Performance Review|Crippling productivity audit.]].'),
      'A <a class="rich-text-term" href="javascript: void(0)" data-sui-tooltip="Crippling productivity audit.">'
        + '<span class="sui-text-accent">Performance Review</span></a>.'
    );
    // The tooltip shows its attribute with innerHTML, so a tip stays text, and
    // {var} is not filled in inside it.
    this.assertEquals(
      RichText.render('[[Term|<b>"x"</b> {planet}]]', {planet: 'Naros'}),
      '<a class="rich-text-term" href="javascript: void(0)" data-sui-tooltip="&amp;lt;b&amp;gt;&amp;quot;x&amp;quot;&amp;lt;/b&amp;gt; &#123;planet&#125;">'
        + '<span class="sui-text-accent">Term</span></a>'
    );
    // Without a tip, a term is as before.
    this.assertEquals(RichText.render('[[Fleet Structs]]'), '<span class="sui-text-accent">Fleet Structs</span>');
  });

  copyLookupTest = new DTest('copyLookupTest', function() {
    this.assertEquals(t('ticker.objectives-updated'), 'Objectives Updated');
    this.assertEquals(hasCopy('no.such.key'), false);

    registerCopy('en', {'test.registered': 'Registered'});
    this.assertEquals(t('test.registered'), 'Registered');

    let threw = false;
    try {
      t('no.such.key');
    } catch (error) {
      threw = true;
    }
    this.assertEquals(threw, true);
  });
}
