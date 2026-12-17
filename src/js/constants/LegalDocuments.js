/**
 * The Privacy Policy and Terms of Service, as HTML.
 *
 * Converted from the Markdown versions of both documents. Headings, bold text
 * and links are the only formatting they use.
 */

export const PRIVACY_POLICY_HTML = `
<p>Last updated December 16, 2026.</p>
<p><strong>You can play Structs without giving us your real name, email address, phone number, home address, age or gender.</strong> Your display name is public. Choose an alias you don't use elsewhere to make it harder to connect your game activity to your real identity.</p>
<p>Slow Ninja Incorporated ("we") is based in Ontario, Canada. We operate the <a href="https://beta.playstructs.com/" target="_blank" rel="noopener noreferrer" class="sui-text-secondary">Structs web app</a> and its leaderboards. We record gameplay to track progress and use Google Analytics to understand how people use the app.</p>
<h2 class="sui-text-secondary">What other people can see</h2>
<p>The public Structs blockchain links your display name, avatar, player ID, guild and game account address to actions such as mining, battles and transfers. Anyone can see your Alpha holdings on guild rosters and watch some battles without signing in.</p>
<p><strong>Public records can be permanent.</strong> On an authorized device, you can change your display name in <strong>Account → Profile</strong>. Earlier names and transactions can remain visible. We can't rewrite blockchain history or erase copies others keep around the world.</p>
<h2 class="sui-text-secondary">Services run by other guilds</h2>
<p>While playing Structs, you may use another guild's game client, website or community channels. Even loading a guild logo in a directory, profile or leaderboard can send your IP address and browser details to the server hosting it.</p>
<p><strong>Slow Ninja Incorporated does not control independently run guild services.</strong> Their privacy and tracking practices may differ from ours. We can't disable their tracking, change their policies or delete their records. Contact the guild operator directly about your data.</p>
<h2 class="sui-text-secondary">What we record and why</h2>
<p><strong>When you play,</strong> we use your player ID, game addresses, public keys and digital signatures to verify actions. Game records let us update balances and rankings, track scores and sync your objectives and Journal progress across devices.</p>
<p><strong>Signup and tutorial tracking begins before you have an account.</strong> We record when you reach or skip steps and which tutorial version you use. Random browser and session IDs help us compare visits and see where players get stuck. Once you have a player ID, we can link it to earlier steps in that session. Other signed-in players can see these steps and times through the game's data service (API).</p>
<p><strong>When you sign in or activate a device,</strong> we save the time, IP address, browser and operating system details with the device's game address. You can review devices in <strong>Account → Devices</strong>. Activation details also pass through the guild's live messaging service for approval. We log server requests and errors to diagnose problems and limit abuse.</p>
<h2 class="sui-text-secondary">What your browser saves</h2>
<p>We use a session cookie to keep you signed in. Local storage saves game progress, preferences, transaction records, a browser ID for signup and training, and the key used to sign game actions. On your first device this can include your 12-word Recovery Key. The tab also stores a temporary session ID and any tutorial steps waiting to be sent.</p>
<p><strong>Save your Recovery Key privately before logging out or clearing site data.</strong> Logging out normally removes this browser's device key. You may need your Recovery Key or approval from another device to return. Some transaction records can remain until you clear site data. Clearing it does not delete server records or public game history.</p>
<h2 class="sui-text-secondary">Google Analytics and Google Fonts</h2>
<p>Google Analytics uses <a href="https://support.google.com/analytics/answer/11397207?hl=en" target="_blank" rel="noopener noreferrer" class="sui-text-secondary">first-party cookies</a> to recognize browsers and visits. Google receives page and referral URLs, browser and device details, and your IP address, which it uses to estimate your location. Depending on the page, <a href="https://support.google.com/analytics/answer/9216061?hl=en" target="_blank" rel="noopener noreferrer" class="sui-text-secondary">measured interactions</a> can include scrolling, clicks to other sites, search terms, video playback, downloads and form starts or submissions.</p>
<p>Our <a href="https://support.google.com/analytics/answer/1011397?hl=en" target="_blank" rel="noopener noreferrer" class="sui-text-secondary">sharing settings</a> let Google use Analytics data to improve its products and provide technical support. Google can use combined, de-identified data for modeling and comparisons, and account information to recommend services to us.</p>
<p>Google also receives your IP address and browser details when the app loads Google Fonts. Google may <a href="https://policies.google.com/privacy?hl=en" target="_blank" rel="noopener noreferrer" class="sui-text-secondary">process information outside your country</a>.</p>
<p>You can manage cookies in your browser or install the <a href="https://tools.google.com/dlpage/gaoptout" target="_blank" rel="noopener noreferrer" class="sui-text-secondary">Google Analytics opt-out add-on</a> in supported browsers. The add-on doesn't stop Structs from recording signup, training or gameplay. Blocking site storage can interfere with sign-in. Learn <a href="https://policies.google.com/technologies/partner-sites" target="_blank" rel="noopener noreferrer" class="sui-text-secondary">how Google uses information from sites and apps</a>.</p>
<h2 class="sui-text-secondary">How long information stays available</h2>
<p>Our <a href="https://support.google.com/analytics/answer/7667196?hl=en" target="_blank" rel="noopener noreferrer" class="sui-text-secondary">Google Analytics retention settings</a> are <strong>2 months for event data</strong> and <strong>14 months for user data</strong>. New activity restarts the 14-month period for the user identifier. Summary reports can last longer. Analytics cookies have a separate default lifetime of two years, which browsers may shorten.</p>
<p>Google's time limits don't apply to our own records. We keep account and progress data between visits and update your device's IP address and browser details when you sign in. Tutorial records and server logs can remain after you stop playing.</p>
<h2 class="sui-text-secondary">Privacy questions and requests</h2>
<p>Email <a href="mailto:info@slow.ninja" target="_blank" rel="noopener noreferrer" class="sui-text-secondary">info@slow.ninja</a> to ask about retention or request access, correction or deletion of information we control. You can also raise a concern or ask to withdraw consent where it applies. We use your email address and message to respond. We may need to verify account ownership. <strong>Never send your Recovery Key or a private key.</strong></p>
`;

export const TERMS_OF_SERVICE_HTML = `
<p>Last updated December 16, 2026.</p>
<p><strong>Structs is for entertainment purposes only.</strong> You can lose game resources, progress or access to your account. We cannot undo actions once the Structs network confirms them.</p>
<p>These Terms are between you and Slow Ninja Incorporated ("we"), a Canadian corporation based in Ontario. They cover the web app and leaderboards we operate at <a href="https://beta.playstructs.com/" target="_blank" rel="noopener noreferrer" class="sui-text-secondary">beta.playstructs.com</a>. By using these services, you agree to these Terms. If you disagree, don't use the services.</p>
<h2 class="sui-text-secondary">Who runs the network</h2>
<p>The Structs network operates beyond our direct control. Independent validators process transactions, and network participants can vote to change the rules. We can't guarantee when an action will take effect or whether the network will stay available.</p>
<p>Other players can raid your planet, take Alpha Ore or destroy your Structs. Guilds can change the permissions or services they offer. We don't control independent guilds, other players or their automated agents. We can't guarantee they will honour promises they make to you.</p>
<h2 class="sui-text-secondary">Interfaces run by others</h2>
<p><strong>Someone else's interface can look exactly like ours.</strong> Its operator can modify the software, monitor your activity, collect what you enter or change the action it asks you to approve. We don't control those versions. A familiar logo or a link from the game doesn't mean we operate or endorse a service.</p>
<p>Check the site address and operator before entering a Recovery Key, connecting a device or approving an action. Other guilds and services may have different terms, privacy policies and tracking practices. Contact their operators directly with questions.</p>
<h2 class="sui-text-secondary">Your keys and permissions</h2>
<p>Keep your 12-word Recovery Key private and store a backup somewhere safe. Anyone with it may gain control of your account. Without the key or another device that can approve access, you may lose your account permanently. We can't recover your key for you.</p>
<p>Review permissions before allowing a device, person or automated agent to act for you. They may be able to transfer resources or grant access to others. Revoking permission later cannot undo confirmed actions.</p>
<h2 class="sui-text-secondary">Using our services</h2>
<p>Use our services lawfully. Don't impersonate others, access accounts without permission or disrupt our services. We may restrict access to our web app to address misuse or protect players. Separate open-source licences continue to govern the software they cover.</p>
<h2 class="sui-text-secondary">Before you approve an action</h2>
<p><strong>Check the action, recipient, amount and permissions before you confirm.</strong> Leaving the transfer screen does not cancel a queued transfer. Your history may take time to update. Check the result before trying again to avoid sending twice.</p>
<p>We cannot reverse a confirmed transfer, return resources sent to the wrong address or restore a destroyed Struct. Where the rules let you cancel a build in progress or change permissions, you submit a new action. The original transaction remains in the public history.</p>
<h2 class="sui-text-secondary">Game resources and risk of loss</h2>
<p>We don't promise that Alpha Matter or other game resources have cash value, can be redeemed for money or will earn a return. Never send real funds to a test network address. We don't guarantee that test network progress or balances will carry over to a future network. Any event rewards are subject to the rules of that event.</p>
<p><strong>You play at your own risk.</strong> Losses can result from ordinary gameplay, mistakes, lost or compromised keys, third-party software, actions by other participants, bugs, delays, outages or changes to the network. You may lose some or all of your resources, progress or access.</p>
<h2 class="sui-text-secondary">Availability and limits on liability</h2>
<p>To the extent the law allows, we provide the web app "as is" and "as available," without express or implied warranties. We don't guarantee uninterrupted access, error-free software or that displayed balances and results always reflect the latest network activity.</p>
<p>To the fullest extent permitted by law, Slow Ninja Incorporated is not liable for losses arising from your use of, or inability to use, the web app, the network or third-party services. This includes the losses described above, loss of data or money, and indirect or consequential damages. Unless the law requires otherwise, we have no obligation to replace what you lose or reimburse you.</p>
<p><strong>You keep all rights and remedies that the law does not let you waive.</strong> Nothing in these Terms excludes or limits liability where the law prohibits doing so.</p>
<h2 class="sui-text-secondary">Governing law and contact</h2>
<p>The laws of Ontario and the federal laws of Canada applicable in Ontario govern these Terms, subject to any mandatory protections where you live. If a provision is unenforceable, the remaining provisions continue to apply to the extent permitted by law.</p>
<p>See our <a href="javascript: void(0)" class="legal-document-privacy-link sui-text-secondary">Privacy Policy</a> for how we handle information. For questions about these Terms, email <a href="mailto:info@slow.ninja" target="_blank" rel="noopener noreferrer" class="sui-text-secondary">info@slow.ninja</a>. Never include your Recovery Key.</p>
`;

