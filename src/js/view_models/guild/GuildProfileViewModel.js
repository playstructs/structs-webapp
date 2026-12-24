import {MenuPage} from "../../framework/MenuPage";
import {AbstractViewModel} from "../../framework/AbstractViewModel";
import {GenericResourceComponent} from "../components/GenericResourceComponent";
import {NumberFormatter} from "../../util/NumberFormatter";
import {exactAlphaAmount} from "../../util/ReactorIntent";

export class GuildProfileViewModel extends AbstractViewModel {

  /**
   * @param {GameState} gameState
   * @param {GuildAPI} guildAPI
   * @param {string} guildId
   * @param {string|null} navItemId the tab to highlight, e.g. Fleet when opened from a Sector Leaderboard
   */
  constructor(
    gameState,
    guildAPI,
    guildId,
    navItemId = null
  ) {
    super();
    this.gameState = gameState;
    this.guildAPI = guildAPI;
    this.guildId = guildId;
    this.navItemId = navItemId;
    this.genericResourceComponent = new GenericResourceComponent(gameState);
    this.numberFormatter = new NumberFormatter();

    this.copyGidBtnId = 'guild-profile-copy-gid-btn';
    this.guildMinimumId = 'guild-profile-guild-minimum';
    this.baseEnergySupplyId = 'guild-profile-base-energy-supply';
    this.commissionId = 'guild-profile-commission';
    this.alphaInfusedId = 'guild-profile-alpha-infused';
    this.energyUsageId = 'guild-profile-energy-usage';

    this.guild = null;
    this.powerStats = 0;
    this.membersCount = null;
    this.completePlanetsCount = 0;
  }

  async fetchPageData() {

    const [guild, powerStats, membersCount, completePlanetsCount] = await Promise.all([
      this.guildAPI.getGuild(this.guildId),
      this.guildAPI.getGuildPowerStats(this.guildId),
      this.guildAPI.countGuildMembers(this.guildId),
      this.guildAPI.countGuildPlanetsCompleted(this.guildId)
    ]);

     this.guild = guild;
     this.powerStats = powerStats;
     this.membersCount = membersCount;
     this.completePlanetsCount = completePlanetsCount;
  }

  initPageCode() {
    document.getElementById(this.copyGidBtnId).addEventListener('click', async function () {
      if (navigator.clipboard) {
        await navigator.clipboard.writeText(this.guild.id);
      }
    }.bind(this));
  }

  /**
   * @return {string} HTML: the exact amount in grams, as the Reactor page shows it
   */
  guildMinimumDisplay() {
    const minimum = this.guild.join_infusion_minimum_p;
    return minimum === null ? '' : this.numberFormatter.formatAlphaHTML(exactAlphaAmount(minimum));
  }

  renderJoinWarningHTML() {
    if (this.guild.id === this.gameState.thisGuild.id) {
      return '';
    }

    let guildWebsiteLink = '';

    if (this.guild.website) {
      guildWebsiteLink = `
        <a 
          href="${this.guild.website}" 
          class="sui-mod-secondary"
          target="_blank"
        >Visit the ${this.guild.name} Guild Site <i class="sui-icon sui-icon-sm icon-link-out"></i></a>
      `;
    }

    return `
      <div class="sui-message-inline-alert sui-mod-warning">
        <i class="sui-icon sui-icon-md icon-info"></i>
        <div class="sui-message-inline-alert-text">
          Players joining a Guild are required to play Structs through that Guild's external game client.
          ${guildWebsiteLink}
        </div>
      </div>
    `;
  }

  renderJoinBtnsHTML() {
    let discordBtn = '';
    let guildBtn = '';

    if (this.guild.socials?.discord_server) {
      discordBtn = `
        <a 
          href="${this.guild.socials.discord_server}" 
          class="sui-screen-btn sui-mod-secondary"
          target="_blank"
        >Join Discord</a>
      `;
    }

    // Switching guilds from the UI is out of scope for the MVP
    // if (this.guild.id !== this.gameState.thisGuild.id) {
    //   guildBtn = `
    //     <a
    //       href="javascript: void(0)"
    //       class="sui-screen-btn sui-mod-primary"
    //     >Join Guild</a>
    //   `;
    // }

    if (discordBtn === '' && guildBtn === '') {
      return '';
    }

    return `
      <div class="sui-screen-btn-flex-wrapper">
        ${discordBtn}
        ${guildBtn}
      </div>
    `;
  }

  renderGuildProfilePicture() {
    let html = `
      <div class="profile-header-image">
        <div class="guild-profile-image-placeholder sui-text-secondary">
          <i class="sui-icon sui-icon-lg icon-unknown"></i>
        </div>
      </div>
    `;

    if (this.guild.logo) {
      html = `
        <div class="profile-header-image">
          <img class="guild-profile-image-wrapper" src="${this.guild.logo}" alt="${this.guild.name} logo"/>
        </div>
      `;
    }

    return html;
  }

  render () {
    this.fetchPageData().then(() => {

      MenuPage.enablePageTemplate(this.navItemId ?? MenuPage.navItemGuildId);

      MenuPage.setPageTemplateHeaderBtn('Guild Profile', true, () => {
        MenuPage.router.back();
      });

      MenuPage.setPageTemplateContent(`
        <div class="profile-layout">
          <div class="profile-header">
            <div class="profile-header-image-container">
              ${this.renderGuildProfilePicture()}
            </div>
            <div class="profile-header-info-container">
              <div class="profile-header-info-name sui-text-display">
                ${this.guild.name ? this.guild.name : 'Name Redacted'}
                <span class="sui-text-secondary">${this.guild.tag ? "[" + this.guild.tag + "]" : ''}</span>
              </div>
              <div class="profile-header-info-player-id">
                Guild ID #${this.guild.id}
                <a id="${this.copyGidBtnId}" href="javascript: void(0)">
                  <div class="icon-wrapper">
                    <i class="sui-icon icon-copy sui-text-secondary"></i>
                  </div>
                </a>
              </div>
            </div>
          </div>
          
          <div class="sui-data-card">
            <div class="sui-data-card-header sui-text-header">Guild Data</div>
            <div class="sui-data-card-body">
              <div class="sui-data-card-row">
                ${this.guild.description ? this.guild.description : 'Description Redacted'}
              </div>
            </div>
          </div>
          
          ${this.renderJoinWarningHTML()}
          
          ${this.renderJoinBtnsHTML()}
          
          <div class="sui-data-card">
            <div class="sui-data-card-header sui-text-header">Guild Power</div>
            <div class="sui-data-card-body">
              <div class="sui-data-card-row">
                <div>
                  Guild Minimum
                  <a 
                    id="guild-minimum-tip"
                    class="sui-text-secondary"
                    href="javascript: void(0)" 
                    data-sui-tooltip="The minimum Alpha Matter that must be infused for Guild Membership."
                  >
                    <i class="sui-icon icon-tip"></i>
                  </a>
                </div>
                <div>
                  ${
                    this.genericResourceComponent.renderHTML(
                      this.guildMinimumId,
                      'sui-icon-alpha-matter',
                      'Minimum alpha required to join guild',
                      this.guildMinimumDisplay()
                    )
                  }
                </div>
              </div>
              <div class="sui-data-card-row">
                <div>
                  Avg. Base Energy Supply
                  <a 
                    id="avg-base-energy-supply-tip"
                    class="sui-text-secondary"
                    href="javascript: void(0)" 
                    data-sui-tooltip="The average amount of Energy supplied to members."
                  >
                    <i class="sui-icon icon-tip"></i>
                  </a>
                </div>
                <div>
                  ${
                    this.genericResourceComponent.renderHTML(
                      this.baseEnergySupplyId,
                      'sui-icon-energy',
                      'Average energy supplied to guild members',
                      this.numberFormatter.formatPowerHTML(this.powerStats.avg_connection_capacity)
                    )
                  }
                </div>
              </div>
              <div class="sui-data-card-row">
                <div>
                  Reactor Efficiency
                  <a 
                    id="alpha-efficiency-tip"
                    class="sui-text-secondary"
                    href="javascript: void(0)" 
                    data-sui-tooltip="The amount of Energy supplied for each additional Alpha Matter infused."
                  >
                    <i class="sui-icon icon-tip"></i>
                  </a>
                </div>
                <div>
                  ${this.numberFormatter.formatPowerHTML(this.guild.reactor_ratio)} <i class="sui-icon sui-icon-md sui-icon-energy"></i> /
                  ${this.numberFormatter.formatGramsHTML(1)} <i class="sui-icon sui-icon-md sui-icon-alpha-matter"></i>
                </div>
              </div>
              <div class="sui-data-card-row">
                <div>Commission</div>
                <div>
                  ${
                    this.genericResourceComponent.renderHTML(
                      this.commissionId,
                      'sui-icon-energy',
                      'The guild\'s cut',
                      Math.floor(this.guild.default_commission * 100) + '%'
                    )
                  }
                </div>
              </div>
              <div class="sui-data-card-row">
                <div>Alpha Infused</div>
                <div>
                  ${
                    this.genericResourceComponent.renderHTML(
                      this.alphaInfusedId,
                      'sui-icon-alpha-matter',
                      'Alpha infused with the guild',
                      this.numberFormatter.formatGramsHTML(this.powerStats.total_fuel)
                    )
                  }
                </div>
              </div>
              <div class="sui-data-card-row">
                <div>Energy Usage</div>
                <div>
                  ${
                    this.genericResourceComponent.renderHTML(
                      this.energyUsageId,
                      'sui-icon-energy',
                      'Cumulative guild member energy usage',
                      `${this.numberFormatter.formatPowerHTML(this.powerStats.total_load)}/${this.numberFormatter.formatPowerHTML(this.powerStats.total_capacity)}`
                    )
                  }
                </div>
              </div>
            </div>
          </div>
          
          <div class="sui-data-card">
            <div class="sui-data-card-header sui-text-header">Guild Statistics</div>
            <div class="sui-data-card-body">
              <div class="sui-data-card-row">
                <div>Members</div>
                <div>${this.numberFormatter.format(this.membersCount)}</div>
              </div>
              <div class="sui-data-card-row">
                <div>Planets Completed</div>
                <div>${this.numberFormatter.format(this.completePlanetsCount)}</div>
              </div>
            </div>
          </div>
          
        </div>
      `);

      MenuPage.hideAndClearDialoguePanel();

      this.initPageCode();

    });
  }
}
