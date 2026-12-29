// The token page's "Fees and community pool" settings: the logic is ui-kit's, shared with the DAO's token actions.
export {
    DEFAULT_FEE_SETTINGS,
    communityPoolError,
    denomConfigValue,
    gasSurchargeError,
    feeSettingChanges as settingChanges,
    feeSettingsError as settingsError,
    feeSettingsFromConfig as settingsFromConfig,
    transferFeeError,
} from '@bze/bze-ui-kit'
export type { FeeSettingChange, FeeSettings } from '@bze/bze-ui-kit'
