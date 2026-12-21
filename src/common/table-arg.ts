import {Args} from '@oclif/core'

/**
 * The table as a positional argument, for commands that also take `--table`. Declare it with
 * `static positionalFlags = {table: true}`; NexCommand.positionalsToFlags turns it into the flag.
 */
export const tableArg = Args.string({description: 'Table name, for example incident. The same as --table.', required: false})

/** The column as a second positional argument, on commands that take `--column`. */
export const columnArg = Args.string({description: 'Column name, for example state. The same as --column.', required: false})

/** The column as a second positional argument, on commands that take `--field`. */
export const fieldArg = Args.string({description: 'Column name, for example state. The same as --field.', required: false})
