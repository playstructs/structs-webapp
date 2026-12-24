import {MenuPage} from "../../framework/MenuPage";
import {AbstractViewModel} from "../../framework/AbstractViewModel";
import {GenericResourceComponent} from "../components/GenericResourceComponent";
import {NumberFormatter} from "../../util/NumberFormatter";
import {exactAlphaAmount} from "../../util/ReactorIntent";
import {PLAYER_TYPES} from "../../constants/PlayerTypes";
import {PfpViewerComponent} from "../components/PfpViewerComponent";

export class AccountProfileViewModel extends AbstractViewModel {

  /**
   * @param {GameState} gameState
   * @param {GuildAPI} guildAPI
   * @param {string} playerId
   */
  constructor(
    gameState,
    guildAPI,
    playerId
  ) {
    super();
    this.gameState = gameState;
    this.guildAPI = guildAPI;
    this.playerId = playerId;
    this.player = null;
    this.guild = null;
    this.isOwnProfile = (this.playerId === this.gameState.keyPlayers[PLAYER_TYPES.PLAYER].id);
    this.numberFormatter = new NumberFormatter();
    this.editUsernameBtnId = 'account-profile-edit-username-btn';
    this.copyPidBtnId = 'account-profile-copy-pid-btn';
    this.copyPidBtnId2 = 'account-profile-copy-pid-btn-2';
    this.copyAddressBtnId = 'account-profile-copy-address-btn';
    this.alphaMatterId = 'account-profile-alpha-matter';
    this.alphaInfusedId = 'account-profile-alpha-infused';
    this.energyUsageId = 'account-profile-energy-usage';
    this.oreMinedId = 'account-profile-ore-mined';
    this.oreStolenId = 'account-profile-ore-stolen';
    this.oreLostId = 'account-profile-ore-lost';
    this.genericResourceComponent = new GenericResourceComponent(gameState);
    this.alphaInfused = '';
    this.playerOreStats = null;
    this.playerPlanetsCompleted = 0;
    this.playerRaidsLaunched = 0;
  }

  async fetchPageData() {
    const infusionPromise = this.guildAPI.getInfusionByPlayerId(this.playerId);
    const playerOreStatsPromise = this.guildAPI.getPlayerOreStats(this.playerId);
    const playerPlanetsCompletedPromise = this.guildAPI.getPlayerPlanetsCompleted(this.playerId);
    const playerRaidsLaunchedPromise = this.guildAPI.getPlayerRaidsLaunched(this.playerId);

    let playerPromise;
    let guildPromise;
    if (this.isOwnProfile) {
      playerPromise = Promise.resolve(this.gameState.keyPlayers[PLAYER_TYPES.PLAYER].player);
      guildPromise = Promise.resolve(this.gameState.thisGuild);
    } else {
      playerPromise = this.guildAPI.getPlayer(this.playerId);
      guildPromise = playerPromise.then((player) => this.guildAPI.getGuild(player.guild_id));
    }

    const [
      player,
      guild,
      infusion,
      playerOreStats,
      playerPlanetsCompleted,
      playerRaidsLaunched
    ] = await Promise.all([
      playerPromise,
      guildPromise,
      infusionPromise,
      playerOreStatsPromise,
      playerPlanetsCompletedPromise,
      playerRaidsLaunchedPromise
    ]);

    this.player = player;
    this.guild = guild;
    // Null when the server could not confirm what the player's vault holds.
    this.alphaInfused = infusion.fuel_p === null ? '' : this.numberFormatter.formatAlphaHTML(exactAlphaAmount(infusion.fuel_p));
    this.playerOreStats = playerOreStats;
    this.playerPlanetsCompleted = playerPlanetsCompleted;
    this.playerRaidsLaunched = playerRaidsLaunched;
  }

  initPageCode() {
    if (this.isOwnProfile) {
      document.getElementById(this.editUsernameBtnId).addEventListener('click', function () {
        MenuPage.router.goto('Account', 'changeUsername');
      });
    }

    document.getElementById(this.copyPidBtnId).addEventListener('click', async function () {
      if (navigator.clipboard) {
        await navigator.clipboard.writeText(this.playerId);
      }
    }.bind(this));
    document.getElementById(this.copyPidBtnId2).addEventListener('click', async function () {
      if (navigator.clipboard) {
        await navigator.clipboard.writeText(this.playerId);
      }
    }.bind(this));
    document.getElementById(this.copyAddressBtnId).addEventListener('click', async function () {
      if (navigator.clipboard) {
        await navigator.clipboard.writeText(this.player.primary_address);
      }
    }.bind(this));
  }

  renderEditUsernameBtnHTML() {
    return this.isOwnProfile
      ? `
        <a id="${this.editUsernameBtnId}" href="javascript: void(0)">
          <i class="sui-icon icon-edit sui-text-secondary"></i>
        </a>
      `
      : '' ;
  }

  getEnergyUsage() {
    const load = this.player.load ? this.player.load : 0;
    const structsLoad = this.player.structs_load ? this.player.structs_load : 0;
    const capacity = this.player.capacity ? this.player.capacity : 0;
    const connectionCapacity = this.player.connection_capacity ? this.player.connection_capacity : 0;

    let totalLoad = load + structsLoad;
    let totalCapacity = capacity + connectionCapacity;
    totalLoad = this.numberFormatter.formatPowerHTML(totalLoad);
    totalCapacity = this.numberFormatter.formatPowerHTML(totalCapacity);

    return `${totalLoad}/${totalCapacity}`;
  }

  renderPageTemplateHeader() {
    if (this.isOwnProfile) {
      MenuPage.enablePageTemplate(MenuPage.navItemAccountId);

      MenuPage.setPageTemplateHeaderBtn('Profile', true, () => {
        MenuPage.router.goto('Account', 'index');
      });
    } else {
      MenuPage.enablePageTemplate(MenuPage.navItemGuildId);

      MenuPage.setPageTemplateHeaderBtn('Player Profile', true, () => {
        MenuPage.router.back();
      });
    }
  }

  renderSkeleton() {
    this.renderPageTemplateHeader();

    MenuPage.setPageTemplateContent(`
      <div class="login-activating-device-layout">
        <img src="/img/loading-3-dots.gif" class="loading-3-dots" alt="3 dots loading animation"/>
      </div>
    `);

    MenuPage.hideAndClearDialoguePanel();
  }

  renderContent() {
    const editUsernameBtn = this.renderEditUsernameBtnHTML();
    const pfpViewer = new PfpViewerComponent(this.player.pfp_client_render_attributes);

    this.renderPageTemplateHeader();

    MenuPage.setPageTemplateContent(`
        <div class="profile-layout">
          <div class="profile-header">
            <div class="profile-header-image-container">
              <div class="profile-header-image">${pfpViewer.renderHTML()}</div>
            </div>
            <div class="profile-header-info-container">
              <div class="profile-header-info-name sui-text-display">
                <span class="sui-text-secondary">${this.player.getTag()}</span>
                ${this.player.getUsername()}
                ${editUsernameBtn}
              </div>
              <div class="profile-header-info-player-id">
                #${this.playerId}
                <a id="${this.copyPidBtnId}" href="javascript: void(0)">
                  <div class="icon-wrapper">
                    <i class="sui-icon icon-copy sui-text-secondary"></i>
                  </div>
                </a>
              </div>
            </div>
          </div>
          
          <div class="sui-data-card">
            <div class="sui-data-card-header sui-text-header">Player Details</div>
            <div class="sui-data-card-body">
              <div class="sui-data-card-row">
                <div>Guild</div>
                <div>${this.guild.name}</div>
              </div>
              <div class="sui-data-card-row">
                <div>
                  Player ID
                  <a 
                    id="player-id-tip"
                    class="sui-text-secondary"
                    href="javascript: void(0)" 
                    data-sui-tooltip="The unique in-game identifier for the player."
                  >
                    <i class="sui-icon icon-tip"></i>
                  </a>
                </div>
                <div>
                  #${this.playerId}
                  <a id="${this.copyPidBtnId2}" href="javascript: void(0)">
                    <i class="sui-icon icon-copy sui-text-secondary"></i>
                  </a>
                </div>
              </div>
              <div class="sui-data-card-row">
                <div>
                  Blockchain Address
                  <a 
                    id="blockchain-address-tip"
                    class="sui-text-secondary"
                    href="javascript: void(0)" 
                    data-sui-tooltip="The public wallet address for the player."
                  >
                    <i class="sui-icon icon-tip"></i>
                  </a>
                </div>
                <div>
                  Copy Address
                  <a id="${this.copyAddressBtnId}" href="javascript:void(0)">
                    <i class="sui-icon icon-copy sui-text-secondary"></i>
                  </a>
                </div>
              </div>
            </div>
          </div>
          
          <div class="sui-data-card">
            <div class="sui-data-card-header sui-text-header">Power</div>
            <div class="sui-data-card-body">
              <div class="sui-data-card-row">
                <div>Alpha Matter</div>
                <div>
                ${
                  this.genericResourceComponent.renderHTML(
                    this.alphaMatterId,
                    'sui-icon-alpha-matter',
                    'Alpha Matter',
                    this.player.alpha === null ? '' : this.numberFormatter.formatGramsHTML(this.player.alpha)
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
                      'Alpha Infused', 
                      this.alphaInfused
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
                      'Energy usage',
                      this.getEnergyUsage()
                    )
                  }
                </div>
              </div>
            </div>
          </div>
          
          <div class="sui-data-card">
            <div class="sui-data-card-header sui-text-header">Statistics</div>
            <div class="sui-data-card-body">
              <div class="sui-data-card-row">
                <div>Planets Completed</div>
                <div>${this.playerPlanetsCompleted}</div>
              </div>
              <div class="sui-data-card-row">
                <div>Raids Launched</div>
                <div>${this.playerRaidsLaunched}</div>
              </div>
              <div class="sui-data-card-row">
                <div>Ore Mined</div>
                <div>
                  ${
                    this.genericResourceComponent.renderHTML(
                      this.oreMinedId,
                      'sui-icon-alpha-ore',
                      'Ore Mined',
                      this.numberFormatter.formatGramsHTML(this.playerOreStats.mined)
                    )
                  }
                </div>
              </div>
              <div class="sui-data-card-row">
                <div>Ore Stolen</div>
                <div>
                  ${
                    this.genericResourceComponent.renderHTML(
                      this.oreStolenId,
                      'sui-icon-alpha-ore',
                      'Ore Stolen',
                      this.numberFormatter.formatGramsHTML(this.playerOreStats.seized)
                    )
                  }
                </div>
              </div>
              <div class="sui-data-card-row">
                <div>Ore Lost</div>
                <div>
                  ${
                    this.genericResourceComponent.renderHTML(
                      this.oreLostId,
                      'sui-icon-alpha-ore',
                      'Ore Lost',
                      this.numberFormatter.formatGramsHTML(this.playerOreStats.forfeited)
                    )
                  }
                </div>
              </div>
            </div>
          </div>
          
        </div>
      `);

    MenuPage.hideAndClearDialoguePanel();

    this.initPageCode();
  }

  render () {
    const navAtRender = MenuPage.router.navigationId;
    this.renderSkeleton();
    this.fetchPageData().then(() => {
      if (navAtRender !== MenuPage.router.navigationId) return;
      this.renderContent();
    });
  }
}
