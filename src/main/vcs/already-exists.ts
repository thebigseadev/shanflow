// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
const EXISTS = /^.*already exists/m

export const saysExists = (output: string): boolean => EXISTS.test(output)

export const fromExists = (output: string): string => output.slice(Math.max(0, output.search(EXISTS)))
