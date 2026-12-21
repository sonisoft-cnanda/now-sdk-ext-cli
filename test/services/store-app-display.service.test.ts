import { describe, it, expect } from '@jest/globals'
import { formatSearchResults, formatInstallResult, formatValidationResult } from '../../src/services/store-app-display.service.js'
import { A, B, batchValidation, C, storeApp, validatedApp } from './app-store.fixtures.js'

describe('store-app-display.service', () => {

  describe('formatSearchResults', () => {
    // ApplicationManager.searchApplications returns the array of applications itself. The formatter used to read
    // results.apps, so the text output was always "No results returned from store search."
    const results = [
      storeApp(),
      storeApp({ isInstalled: true, isInstalledAndUpdateAvailable: true, latest_version: '2.0.0', name: 'Asset Tools', scope: 'sn_asset_tools', sys_id: B, vendor: 'Acme', version: '1.4.0' }),
    ]

    describe('JSON output', () => {
      it('is the array core returned, as one JSON string', () => {
        const lines = formatSearchResults(results, true)
        expect(lines).toHaveLength(1)
        expect(JSON.parse(lines[0])).toEqual(results)
      })
    })

    describe('text output', () => {
      it('lists the applications core returned', () => {
        const output = formatSearchResults(results, false).join('\n')
        expect(output).not.toContain('No results returned')
        expect(output).toContain('Found 2 application(s)')
        expect(output).toContain('1. ITSM Virtual Agent')
        expect(output).toContain('2. Asset Tools')
        expect(output).toContain('Total: 2 application(s)')
      })

      it('shows scope, version, install state, vendor and sys_id of each', () => {
        const output = formatSearchResults([results[0]], false).join('\n')
        expect(output).toContain('Scope:      sn_itsm_va')
        expect(output).toContain('Version:    4.2.1')
        expect(output).toContain('Installed:  No')
        expect(output).toContain('Vendor:     ServiceNow')
        expect(output).toContain(`Sys ID:     ${A}`)
      })

      it('shows the latest version only when it is not the version', () => {
        expect(formatSearchResults([results[0]], false).join('\n')).not.toContain('Latest:')
        const output = formatSearchResults([results[1]], false).join('\n')
        expect(output).toContain('Version:    1.4.0')
        expect(output).toContain('Latest:     2.0.0')
        expect(output).toContain('Installed:  Yes')
      })

      it('says so when core returned no applications', () => {
        const output = formatSearchResults([], false).join('\n')
        expect(output).toContain('Found 0 application(s)')
        expect(output).toContain('No applications found matching the search criteria.')
      })

      it('handles a missing result', () => {
        const output = formatSearchResults(null as never, false).join('\n')
        expect(output).toContain('No results returned')
      })
    })
  })

  describe('formatInstallResult', () => {

    describe('JSON output', () => {
      it('should return JSON string when jsonOutput is true', () => {
        const result = {
          success: true,
          percent_complete: 100,
          status_label: 'Completed',
          status_message: '',
          error: '',
        }
        const lines = formatInstallResult(result, true)
        expect(lines).toHaveLength(1)

        const parsed = JSON.parse(lines[0])
        expect(parsed.success).toBe(true)
        expect(parsed.percent_complete).toBe(100)
      })
    })

    describe('text output', () => {
      it('should display success status', () => {
        const result = {
          success: true,
          percent_complete: 100,
          status_label: 'Completed',
        }
        const lines = formatInstallResult(result, false)
        const output = lines.join('\n')
        expect(output).toContain('Success:         true')
        expect(output).toContain('Status:          Completed')
        expect(output).toContain('Progress:        100%')
      })

      it('should display error when present', () => {
        const result = {
          success: false,
          percent_complete: 50,
          status_label: 'Failed',
          error: 'Dependency not met',
        }
        const lines = formatInstallResult(result, false)
        const output = lines.join('\n')
        expect(output).toContain('Error:           Dependency not met')
      })

      it('should display progress link when present', () => {
        const result = {
          links: { progress: { id: 'prog-001', url: '/progress' } },
          percent_complete: 0,
          status: 'pending',
          status_label: 'Pending',
        }
        const lines = formatInstallResult(result, false)
        const output = lines.join('\n')
        expect(output).toContain('Progress ID:     prog-001')
        expect(output).toContain('Progress URL:    /progress')
      })

      it('should handle null result', () => {
        const lines = formatInstallResult(null, false)
        const output = lines.join('\n')
        expect(output).toContain('No result returned')
      })
    })
  })

  describe('formatValidationResult', () => {
    // Core's BatchValidationResult has isValid and a number of errors. The formatter used to read valid, errors[]
    // and warnings[], so the text output was always "Valid: No ... Validation failed".
    const mixed = batchValidation([
      validatedApp(),
      validatedApp({ id: B, installed_version: '1.4.0', isUpdateAvailable: true, isVersionMatch: false, name: 'Asset Tools', needsAction: true, requested_version: '2.0.0', validationStatus: 'update_needed' }),
      // What core returns when the application is not on the instance: no name, no installed version.
      { error: 'Application not found on instance', id: C, isInstalled: false, isUpdateAvailable: false, isVersionMatch: false, needsAction: true, requested_version: '1.0.0', validationStatus: 'not_installed' },
    ])

    describe('JSON output', () => {
      it('is the result core returned, as one JSON string', () => {
        const lines = formatValidationResult(mixed, true)
        expect(lines).toHaveLength(1)
        expect(JSON.parse(lines[0])).toEqual(mixed)
      })
    })

    describe('text output', () => {
      it('reports a batch with no errors as valid, with the counts', () => {
        const output = formatValidationResult(mixed, false).join('\n')
        expect(output).toContain('Valid:               Yes')
        expect(output).toContain('Applications:        3')
        expect(output).toContain('Already valid:       1')
        expect(output).toContain('Needs installation:  1')
        expect(output).toContain('Needs upgrade:       1')
        expect(output).toContain('Errors:              0')
        expect(output).toContain('Validation passed')
        expect(output).not.toContain('Validation failed')
      })

      it('lists each application with its status and versions', () => {
        const output = formatValidationResult(mixed, false).join('\n')
        expect(output).toContain('1. ITSM Virtual Agent')
        expect(output).toContain(`Sys ID:     ${A}`)
        expect(output).toContain('Status:     valid')
        expect(output).toContain('2. Asset Tools')
        expect(output).toContain('Status:     update_needed')
        expect(output).toContain('Requested:  2.0.0')
        expect(output).toContain('Installed:  1.4.0')
        // No name from core: the sys_id stands in for it.
        expect(output).toContain(`3. ${C}`)
        expect(output).toContain('Status:     not_installed')
        expect(output).toContain('Installed:  No')
        expect(output).toContain('Error:      Application not found on instance')
      })

      it('reports a batch as not valid when an application could not be checked', () => {
        const failed = batchValidation([
          validatedApp(),
          { error: 'Request failed with status code 403', id: B, isInstalled: false, isUpdateAvailable: false, isVersionMatch: false, needsAction: false, requested_version: '2.0.0', validationStatus: 'error' },
        ])
        const output = formatValidationResult(failed, false).join('\n')
        expect(output).toContain('Valid:               No')
        expect(output).toContain('Errors:              1')
        expect(output).toContain('Status:     error')
        expect(output).toContain('Error:      Request failed with status code 403')
        expect(output).toContain('Validation failed: 1 application(s) could not be checked.')
      })

      it('handles a missing result', () => {
        const output = formatValidationResult(null as never, false).join('\n')
        expect(output).toContain('No result returned')
      })
    })
  })
})
