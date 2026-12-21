/**
 * Core's result shapes for the app and store commands, field for field from the types in
 * @sonisoft/now-sdk-ext-core (CompanyApplications.d.ts, ApplicationDetailModel.d.ts, ApplicationManager.d.ts,
 * AppRepoApplication.d.ts). Typed against core, so a field core renames or drops stops these compiling.
 * The values are made up; the shapes are not.
 */
import type {
  ApplicationDetailModel,
  ApplicationValidationResult,
  AppRepoInstallResponse,
  AppRepoOperationResult,
  BatchValidationResult,
  CompanyApplication,
  CompanyApplicationsResponse,
  CompanyApplicationVersion,
} from '@sonisoft/now-sdk-ext-core'

export const A = 'a'.repeat(32)
export const B = 'b'.repeat(32)
export const C = 'c'.repeat(32)

/** One version of a company application, as getCompanyApplications returns it in `versions`. */
export function companyVersion(version: string, date: string): CompanyApplicationVersion {
  return {
    auto_update: 'false',
    block_install: false,
    block_message: null,
    compatibilities: 'Xanadu,Yokohama',
    contains_plugins: false,
    custom_table_count: '2',
    demo_data: false,
    dependencies: null,
    display_message: '',
    has_manifest: true,
    indicators: [],
    lob: [],
    name: 'Asset Tools',
    needs_app_engine_licensing: false,
    number: version,
    price_type: 'free',
    publish_date: `${date} 08:00:00`,
    publish_date_display: date,
    remote_application: A,
    scope: 'x_acme_assets',
    short_description: null,
    sortable_version: 1,
    source_app_id: A,
    store_link: '',
    sys_id: C,
    title: `Asset Tools ${version}`,
    upload_info: '',
    vendor: 'Acme',
    vendor_key: 'acme',
    version,
    version_display: version,
  }
}

/** A company application as CompanyApplications returns it. Not installed unless overridden. */
export function companyApp(overrides: Partial<CompanyApplication> = {}): CompanyApplication {
  return {
    active: true,
    app_schedule_details: {},
    assigned_version: '',
    block_install: false,
    block_message: '',
    can_edit_in_studio: false,
    can_install_or_upgrade: true,
    can_install_or_upgrade_customization: false,
    can_open_in_studio: false,
    compatibilities: 'Xanadu,Yokohama',
    contains_plugins: false,
    custom_table_count: '2',
    customized_version_info: {},
    demo_data: 'no_demo_data',
    dependencies: null,
    display_message: null,
    has_manifest: true,
    indicators: [],
    install_date: '',
    installed_as_dependency: false,
    isAppstorePlugin: false,
    isInstalled: false,
    is_customized_app: false,
    is_store_app: false,
    latest_version: '2.1.0',
    latest_version_display: '2.1.0',
    link: '',
    lob: [],
    logo: '',
    name: 'Asset Tools',
    needs_app_engine_licensing: false,
    optional_apps_available: false,
    price_type: 'free',
    products: [],
    publish_date_display: '2025-06-01',
    scope: 'x_acme_assets',
    shared_internally: 'true',
    short_description: 'Tools for asset managers',
    source: A,
    store_link: '',
    sys_code: null,
    sys_created_on: '2025-01-01 08:00:00',
    sys_created_on_display: '2025-01-01 08:00:00',
    sys_id: A,
    sys_updated_on: '2025-06-01 08:00:00',
    sys_updated_on_display: '2025-06-01 08:00:00',
    uninstall_blocked: false,
    update_date: '',
    upload_info: '',
    vendor: 'Acme',
    vendor_prefix: 'x_acme',
    version: '',
    versions: [companyVersion('1.0.0', '2025-01-01'), companyVersion('2.0.0', '2025-03-01'), companyVersion('2.1.0', '2025-06-01')],
    ...overrides,
  }
}

/** The response of CompanyApplications.getCompanyApplications. */
export function companyAppsResponse(data: CompanyApplication[]): CompanyApplicationsResponse {
  return {
    appServer: 'https://apprepo.service-now.com',
    data,
    dataProcessingTime: 150,
    reporesponsetime: 90,
    storeURL: 'https://store.servicenow.com',
    storetrackerId: '',
  }
}

/** The response of AppRepoApplication.installFromAppRepo: the install was started. */
export function repoInstallStarted(): AppRepoInstallResponse {
  return {
    error: '',
    links: {progress: {id: B, url: `https://dev.service-now.com/api/sn_cicd/progress/${B}`}},
    percent_complete: 0,
    status: '0',
    status_detail: '',
    status_label: 'Pending',
    status_message: '',
  }
}

/** The result of AppRepoApplication.installFromAppRepoAndWait. Successful unless overridden. */
export function repoInstallResult(overrides: Partial<AppRepoOperationResult> = {}): AppRepoOperationResult {
  return {
    error: '',
    links: {progress: {id: B, url: `https://dev.service-now.com/api/sn_cicd/progress/${B}`}},
    percent_complete: 100,
    status: '2',
    status_detail: '',
    status_label: 'Successful',
    status_message: 'This operation succeeded',
    success: true,
    ...overrides,
  }
}

/** One application as ApplicationManager.searchApplications returns it: an element of the array. */
export function storeApp(overrides: Partial<ApplicationDetailModel> = {}): ApplicationDetailModel {
  return {
    active: true,
    app_schedule_details: {},
    assigned_version: '',
    can_edit_in_studio: false,
    can_install_or_upgrade: true,
    can_install_or_upgrade_customization: false,
    can_open_in_studio: false,
    compatibilities: 'Xanadu,Yokohama',
    contains_plugins: false,
    custom_table_count: '0',
    customized_version_info: {},
    customizedFilesQuery: '',
    demo_data: 'no_demo_data',
    dependencies: '',
    display_message: '',
    indicators: [],
    install_date: '',
    install_tracker_id: '',
    installationInfo: {},
    installed_as_dependency: false,
    installedFilesQuery: '',
    is_customized_app: false,
    is_store_app: true,
    isAppstorePlugin: false,
    isCustomizationUpdateAvailable: false,
    isInstalled: false,
    isInstalledAndUpdateAvailable: false,
    isSubscriptionApplicable: false,
    latest_version: '4.2.1',
    latest_version_display: '4.2.1',
    link: '',
    lob: [],
    logo: '',
    name: 'ITSM Virtual Agent',
    needs_app_engine_licensing: false,
    new_guided_setup_id: '',
    optional_apps_available: false,
    price_type: 'free',
    products: [],
    publish_date_display: '2025-05-01',
    scope: 'sn_itsm_va',
    shared_internally: false,
    short_description: 'Virtual Agent conversations for ITSM',
    source: A,
    store_link: '',
    sys_code: '',
    sys_created_on: '2025-01-01 08:00:00',
    sys_created_on_display: '2025-01-01 08:00:00',
    sys_id: A,
    sys_updated_on: '2025-05-01 08:00:00',
    sys_updated_on_display: '2025-05-01 08:00:00',
    time_taken: 12,
    uninstall_blocked: false,
    update_date: '',
    upgradeDetailsInfo: {},
    upgradeHistoryId: '',
    upload_info: '',
    userDateFormat: 'yyyy-MM-dd',
    vendor: 'ServiceNow',
    vendor_prefix: 'sn',
    version: '4.2.1',
    version_display: '4.2.1',
    versions: [],
    ...overrides,
  }
}

/** One application of a BatchValidationResult. Installed at the requested version unless overridden. */
export function validatedApp(overrides: Partial<ApplicationValidationResult> = {}): ApplicationValidationResult {
  return {
    id: A,
    installed_version: '4.2.1',
    isInstalled: true,
    isUpdateAvailable: false,
    isVersionMatch: true,
    name: 'ITSM Virtual Agent',
    needsAction: false,
    requested_version: '4.2.1',
    validationStatus: 'valid',
    ...overrides,
  }
}

/**
 * What ApplicationManager.validateBatchDefinition returns, with the counts core derives from the applications:
 * `errors` is a number, and isValid is true when it is 0.
 */
export function batchValidation(applications: ApplicationValidationResult[]): BatchValidationResult {
  const count = (...statuses: string[]): number => applications.filter(app => statuses.includes(app.validationStatus)).length
  const errors = count('error')
  return {
    alreadyValid: count('valid'),
    applications,
    errors,
    isValid: errors === 0,
    needsInstallation: count('not_installed'),
    needsUpgrade: count('update_needed', 'mismatch'),
    totalApplications: applications.length,
  }
}
