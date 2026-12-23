import {AbstractController} from "../framework/AbstractController";
import {IndexView} from "../view_models/IndexViewModel";
import {IntroductionViewModel} from "../view_models/signup/IntroductionViewModel";
import {ConnectingToCorp1ViewModel} from "../view_models/signup/ConnectingToCorp1ViewModel";
import {ConnectingToCorp2ViewModel} from "../view_models/signup/ConnectingToCorp2ViewModel";
import {IncomingCall1ViewModel} from "../view_models/signup/IncomingCall1ViewModel";
import {IncomingCall2ViewModel} from "../view_models/signup/IncomingCall2ViewModel";
import {IncomingCall3ViewModel} from "../view_models/signup/IncomingCall3ViewModel";
import {SetUsernameViewModel} from "../view_models/signup/SetUsernameViewModel";
import {RecoveryKeyIntroViewModel} from "../view_models/signup/RecoveryKeyIntroViewModel";
import {RecoveryKeyCreationViewModel} from "../view_models/signup/RecoveryKeyCreationViewModel";
import {WalletManager} from "../managers/WalletManager";
import {RecoveryKeyConfirmationViewModel} from "../view_models/signup/RecoveryKeyConfirmationViewModel";
import {LoggingInViewModel} from "../view_models/login/LoggingInViewModel";
import {RecoveryKeyFaqViewModel} from "../view_models/signup/RecoveryKeyFaqViewModel";
import {SignupSuccessViewModel} from "../view_models/signup/SignupSuccessViewModel";
import {AuthManager} from "../managers/AuthManager";
import {Orientation1ViewModel} from "../view_models/signup/Orientation1ViewModel";
import {Orientation2ViewModel} from "../view_models/signup/Orientation2ViewModel";
import {Orientation3ViewModel} from "../view_models/signup/Orientation3ViewModel";
import {Orientation4ViewModel} from "../view_models/signup/Orientation4ViewModel";
import {Orientation5ViewModel} from "../view_models/signup/Orientation5ViewModel";
import {Orientation6ViewModel} from "../view_models/signup/Orientation6ViewModel";
import {Orientation7ViewModel} from "../view_models/signup/Orientation7ViewModel";
import {Orientation8ViewModel} from "../view_models/signup/Orientation8ViewModel";
import {OrientationEndViewModel} from "../view_models/signup/OrientationEndViewModel";
import {TutorialMode} from "../tutorial/TutorialMode";
import {onboardingTelemetry} from "../telemetry/OnboardingTelemetry";
import {ActivateDeviceViewModel} from "../view_models/login/ActivateDeviceViewModel";
import {ActivateDeviceVerifyViewModel} from "../view_models/login/ActivateDeviceVerifyViewModel";
import {ActivationCodeInfoDTO} from "../dtos/ActivationCodeInfoDTO";
import {ActivateDeviceCancelledViewModel} from "../view_models/login/ActivateDeviceCancelledViewModel";
import {
  ActivateDeviceWaitingForApprovalViewModel
} from "../view_models/login/ActivateDeviceWaitingForApprovalViewModel";
import {ActivatingDeviceViewModel} from "../view_models/login/ActivatingDeviceViewModel";
import {ActivateDeviceCompleteViewModel} from "../view_models/login/ActivateDeviceCompleteViewModel";
import {RecoverAccountStartViewModel} from "../view_models/login/RecoverAccountStartViewModel";
import {RecoverAccountSuccessViewModel} from "../view_models/login/RecoverAccountSuccessViewModel";
import {RecoverAccountFailViewModel} from "../view_models/login/RecoverAccountFailViewModel";
import {LogoutPermissionsWarningViewModel} from "../view_models/logout/LogoutPermissionsWarningViewModel";
import {LogoutAssetsWarningViewModel} from "../view_models/logout/LogoutAssetsWarningViewModel";
import {LogoutAssetsRemainViewModel} from "../view_models/logout/LogoutAssetsRemainViewModel";
import {PartialSweep} from "../managers/DeviceChangePreparation";
import {LogoutDeviceConfirmViewModel} from "../view_models/logout/LogoutDeviceConfirmViewModel";
import {MenuPage} from "../framework/MenuPage";
import {MenuWaitingOptions} from "../options/MenuWaitingOptions";
import {SetPfpViewModel} from "../view_models/signup/SetPfpViewModel";
import {OrientationPresentationOfferViewModel} from "../view_models/signup/OrientationPresentationOfferViewModel";
import {OrientationResponseViewModel} from "../view_models/signup/OrientationResponseViewModel";
import {OrientationDeclinedViewModel} from "../view_models/signup/OrientationDeclinedViewModel";
import {OrientationEightHoursLaterViewModel} from "../view_models/signup/OrientationEightHoursLaterViewModel";
import {OrientationStructsViewModel} from "../view_models/signup/OrientationStructsViewModel";
import {OrientationNoResponsibilityViewModel} from "../view_models/signup/OrientationNoResponsibilityViewModel";
import {SkipTutorialConfirmViewModel} from "../view_models/signup/SkipTutorialConfirmViewModel";
import {LoginOptionsViewModel} from "../view_models/login/LoginOptionsViewModel";
import {LegalDocumentViewModel} from "../view_models/legal/LegalDocumentViewModel";
import {PRIVACY_POLICY_HTML, TERMS_OF_SERVICE_HTML} from "../constants/LegalDocuments";

export class AuthController extends AbstractController {

  /**
   *
   * @param {GameState} gameState
   * @param {GuildAPI} guildAPI
   * @param {WalletManager} walletManager
   * @param {AuthManager} authManager
   */
  constructor(
    gameState,
    guildAPI,
    walletManager,
    authManager
  ) {
    super('Auth', gameState);
    this.guildAPI = guildAPI;
    this.walletManager = walletManager;
    this.authManager  = authManager;
  }

  index() {
    const viewModel = new IndexView();
    viewModel.render();
  }

  /**
   * The opening crawl, played over the title screen once per browser session.
   */
  introduction() {
    if (sessionStorage.getItem('introductionSeen')) {
      this.index();
      return;
    }
    sessionStorage.setItem('introductionSeen', '1');

    this.index();

    const viewModel = new IntroductionViewModel(() => {});
    viewModel.render();
  }

  signupConnectingToCorporate1() {
    const viewModel = new ConnectingToCorp1ViewModel();
    viewModel.render();
  }

  signupConnectingToCorporate2() {
    const viewModel = new ConnectingToCorp2ViewModel();
    viewModel.render();
  }

  signupIncomingCall1() {
    const viewModel = new IncomingCall1ViewModel();
    viewModel.render();
  }

  signupIncomingCall2() {
    const viewModel = new IncomingCall2ViewModel();
    viewModel.render();
  }

  signupIncomingCall3() {
    const viewModel = new IncomingCall3ViewModel();
    viewModel.render();
  }

  signupPfp() {
    const viewModel = new SetPfpViewModel(this.gameState);
    viewModel.render();
  }

  signupSetUsername() {
    const viewModel = new SetUsernameViewModel(this.gameState);
    viewModel.render();
  }

  signupRecoveryKeyIntro() {
    const viewModel = new RecoveryKeyIntroViewModel();
    viewModel.render();
  }

  signupRecoveryKeyCreation() {
    if (this.gameState.mnemonic === null) {
      this.gameState.mnemonic = this.walletManager.createMnemonic();
    }
    const viewModel = new RecoveryKeyCreationViewModel(this.gameState.mnemonic);
    viewModel.render();
  }

  signupRecoveryKeyConfirmation() {
    const viewModel = new RecoveryKeyConfirmationViewModel(
      this.gameState,
      this.authManager
    );
    viewModel.render();
  }

  /**
   * @param {object} options
   */
  signupRecoveryKeyConfirmFail(options) {
    const viewModel = new RecoveryKeyCreationViewModel(this.gameState.mnemonic);
    viewModel.render(options.view);
  }

  /**
   * @param {object} options
   */
  signupRecoveryKeyFaq(options) {
    const viewModel = new RecoveryKeyFaqViewModel(options.backButtonHandler);
    viewModel.render();
  }

  signupSuccess() {
    const viewModel = new SignupSuccessViewModel();
    viewModel.render();
  }

  loggingIn() {
    const viewModel = new LoggingInViewModel();
    viewModel.render();
  }

  orientation1() {
    const viewModel = new Orientation1ViewModel();
    viewModel.render();
  }

  orientationPresentationOffer() {
    const viewModel = new OrientationPresentationOfferViewModel();
    viewModel.render();
  }

  orientationResponse() {
    const viewModel = new OrientationResponseViewModel(this.gameState);
    viewModel.render();
  }

  orientationDeclined() {
    const viewModel = new OrientationDeclinedViewModel();
    viewModel.render();
  }

  orientationEightHoursLater() {
    const viewModel = new OrientationEightHoursLaterViewModel();
    viewModel.render();
  }

  orientation2() {
    const viewModel = new Orientation2ViewModel();
    viewModel.render();
  }

  orientation3() {
    const viewModel = new Orientation3ViewModel();
    viewModel.render();
  }

  orientation4() {
    const viewModel = new Orientation4ViewModel();
    viewModel.render();
  }

  orientation5() {
    const viewModel = new Orientation5ViewModel();
    viewModel.render();
  }

  orientationStructs() {
    const viewModel = new OrientationStructsViewModel();
    viewModel.render();
  }

  orientation6() {
    const viewModel = new Orientation6ViewModel();
    viewModel.render();
  }

  orientation7() {
    const viewModel = new Orientation7ViewModel();
    viewModel.render();
  }

  orientation8() {
    const viewModel = new Orientation8ViewModel();
    viewModel.render();
  }

  orientationNoResponsibility() {
    const viewModel = new OrientationNoResponsibilityViewModel();
    viewModel.render();
  }

  orientationEnd() {
    const viewModel = new OrientationEndViewModel();
    viewModel.render();
  }

  skipTutorialConfirm() {
    const viewModel = new SkipTutorialConfirmViewModel(
      () => TutorialMode.launch(),
      () => {
        onboardingTelemetry.skipped('orientation.tutorial_offer');
        TutorialMode.markSkipped();
        MenuPage.close();
      }
    );
    viewModel.render();
  }

  loginOptions() {
    const viewModel = new LoginOptionsViewModel();
    viewModel.render();
  }

  /**
   * @param {{backTo?: {controller: string, method: string, options?: object}}} options where Back
   *   goes: the title screen unless the Account menu opened the page
   */
  privacyPolicy(options = {}) {
    this.renderLegalDocument('Privacy Policy', PRIVACY_POLICY_HTML, options);
  }

  /**
   * @param {{backTo?: {controller: string, method: string, options?: object}}} options
   */
  termsOfService(options = {}) {
    this.renderLegalDocument('Terms of Service', TERMS_OF_SERVICE_HTML, options);
  }

  /**
   * @param {string} title
   * @param {string} documentHtml
   * @param {{backTo?: {controller: string, method: string, options?: object}}} options
   */
  renderLegalDocument(title, documentHtml, options) {
    const backTo = options?.backTo ?? {controller: 'Auth', method: 'index'};
    const viewModel = new LegalDocumentViewModel(
      title,
      documentHtml,
      () => MenuPage.router.goto(backTo.controller, backTo.method, backTo.options ?? {}),
      // Back from the linked Privacy Policy returns to this document, which keeps its own way back.
      () => MenuPage.router.goto('Auth', 'privacyPolicy', {
        backTo: {controller: 'Auth', method: 'termsOfService', options: {backTo}}
      })
    );
    viewModel.render();
  }

  loginActivateDevice() {
    const viewModel = new ActivateDeviceViewModel(this.guildAPI);
    viewModel.render();
  }

  /**
   * @param {ActivationCodeInfoDTO|null} activationCodeInfoDTO
   */
  loginActivateDeviceVerify(activationCodeInfoDTO = null) {
    const viewModel = new ActivateDeviceVerifyViewModel(
      this.authManager,
      activationCodeInfoDTO
    );
    viewModel.render();
  }

  /**
   * @param {{withdrawn?: boolean}} options
   */
  loginActivateDeviceCancelled(options = {}) {
    const viewModel = new ActivateDeviceCancelledViewModel(!!options?.withdrawn);
    viewModel.render();
  }

  /**
   * @param {ActivationCodeInfoDTO|null} activationCodeInfoDTO
   */
  loginActivateDeviceWaitingForApproval(activationCodeInfoDTO = null) {
    const viewModel = new ActivateDeviceWaitingForApprovalViewModel(
      this.gameState,
      activationCodeInfoDTO,
      this.authManager
    );
    viewModel.render();
  }

  /**
   * @param {ActivationCodeInfoDTO|null} activationCodeInfoDTO
   */
  loginActivatingDevice(activationCodeInfoDTO) {
    const viewModel = new ActivatingDeviceViewModel(
      this.gameState,
      this.authManager,
      activationCodeInfoDTO
    );
    viewModel.render();
  }

  loginActivateDeviceComplete() {
    const viewModel = new ActivateDeviceCompleteViewModel(this.gameState);
    viewModel.render();
  }

  loginRecoverAccountStart() {
    const viewModel = new RecoverAccountStartViewModel(this.gameState, this.authManager);
    viewModel.render();
  }

  loginRecoverAccountSuccess() {
    const viewModel = new RecoverAccountSuccessViewModel();
    viewModel.render();
  }

  loginRecoverAccountFail(options = {}) {
    const viewModel = new RecoverAccountFailViewModel(options.unavailable === true);
    viewModel.render();
  }

  /**
   * @param {object} options
   */
  logout(options = {}) {

    const addressToRevoke = options.hasOwnProperty('address') ? options.address : null;

    const menuWaitingOptions = new MenuWaitingOptions();
    menuWaitingOptions.headerBtnLabel = 'Logout';
    menuWaitingOptions.waitingMessage = 'Logging out.';

    MenuPage.router.goto('Generic', 'menuWaiting', menuWaitingOptions);

    if (addressToRevoke) {
      const signal=MenuPage.router.navigationSignal;
      const isCurrentDevice=addressToRevoke === this.gameState.signingAccount.address;
      const acceptPartialSweep=options.acceptPartialSweep === true;
      this.authManager.revokeAddress(addressToRevoke,signal,{acceptPartialSweep}).then(success=>{
        if (!signal.aborted && (!success || !isCurrentDevice)) MenuPage.router.goto('Account','devices');
      }).catch(error=>{
        if (!signal.aborted && error instanceof PartialSweep) {
          MenuPage.router.goto('Auth','logoutAssetsRemain',options);
        } else if (!signal.aborted) {
          console.debug('[DeviceRevocation] revocation unavailable:',error);
          MenuPage.router.goto('Account','devices');
        }
      });
    } else {
      this.authManager.logout();
    }
  }

  /**
   * @param {PlayerAddress} playerAddress
   */
  logoutDeviceConfirm(playerAddress) {
    const viewModel = new LogoutDeviceConfirmViewModel(this.gameState, playerAddress);
    viewModel.render();
  }

  /**
   * @param {PlayerAddress} playerAddress
   */
  logoutAssetsWarning(playerAddress) {
    const viewModel = new LogoutAssetsWarningViewModel(this.gameState, playerAddress);
    viewModel.render();
  }

  /**
   * @param {PlayerAddress} playerAddress
   */
  logoutAssetsRemain(playerAddress) {
    const viewModel = new LogoutAssetsRemainViewModel(this.gameState, playerAddress);
    viewModel.render();
  }

  /**
   * @param {PlayerAddress} playerAddress
   */
  logoutPermissionsWarning(playerAddress) {
    const viewModel = new LogoutPermissionsWarningViewModel(this.gameState, playerAddress);
    viewModel.render();
  }
}
