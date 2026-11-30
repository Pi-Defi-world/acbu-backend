# WASM Integrity Verification

The `.github/workflows/verify-wasm-integrity.yml` workflow checks SHA-256 checksums for
Soroban/Stellar WASM artifacts present in this repository. It validates existing binaries;
it does not compile contract source code.

## How it works

The workflow runs on pushes and pull requests targeting `main`, `dev`, or `develop` when
`contracts/**`, `wasm/**`, `.wasm-checksums`, or the workflow itself changes. It can also
be started manually with `workflow_dispatch`.

The job scans the checkout for `*.wasm` files, then:

1. Runs `sha256sum --check .wasm-checksums` to fail on missing or mismatched recorded
   checksums.
2. Checks that each discovered WASM path is registered in `.wasm-checksums`.
3. Emits a warning for checksum entries that refer to files that no longer exist.
4. If there are no WASM files, skips checksum verification successfully.

The workflow does not build Rust crates or produce WASM artifacts.

## Contract build verification scope

The integrity workflow in this backend repository is an artifact checksum check, not a
contract build matrix. The backend checkout does not contain a Rust workspace or contract
crate manifests; its Soroban contract references are diagnostic strings in
`src/services/stellar/sorobanInvokeErrors.ts`. Consequently, this workflow cannot compile
the contract workspace from this checkout.

Issue `Pi-Defi-world/acbu-backend#1380` requests compiling and verifying all nine contracts,
including the additional `savings_vault`, `lending_pool`, `escrow`, and `multisig` contracts.
Implementing that build-matrix check requires running it in, or explicitly checking out,
the repository that contains the contract workspace. Adding those build targets to this
backend workflow without that source workspace would not verify the contracts and could
make CI fail.

## Registering a new WASM artifact

After compiling a Soroban contract, add its checksum to `.wasm-checksums`:

```bash
node --test tests/wasmIntegrity.test.js
node scripts/ci/verify-wasm-integrity.js --dir path/to/target/wasm32-unknown-unknown/release --print-candidates
node scripts/ci/verify-wasm-integrity.js --dir path/to/target/wasm32-unknown-unknown/release --lock .wasm-checksums
```

The main backend CI and staging deployment pipelines consume the reusable
workflow as a required dependency. Their integrity check **must not** be
suppressed with `|| true`, `continue-on-error`, or a "no WASM found" pass path.

## Deployment scope and separate source-repository controls

This gate covers the **backend's** CI and staging deployment decisions and the
nine approved binaries compiled from pinned source. It does not by itself
change `Pi-Defi-world/acbu-smart-contract`'s independent on-chain deployment
workflow. That repository's `deploy.yml` currently tolerates failure of
`verify_deployment.sh` (`|| true`); its maintainers must remove that bypass and
verify the same approved artifact digests **at the point of actual on-chain
submission**. A backend status check alone cannot prove that independently
submitted on-chain bytecode matches reviewed artifacts.

## Separate Soroban performance and budget guard

WASM integrity checks are **not** a substitute for contract performance checks.
The pre-existing `.github/workflows/soroban-contract-benchmarks.yml` and
`scripts/ci/check-contract-budget.js` cover budget ceilings for contract
binaries and invocations independently of the SHA-256 approval lock:

- Maximum WASM binary size: 256 KiB (262,144 bytes)
- Maximum CPU instructions: 100,000,000 per invocation
- Maximum memory: 40 MiB (41,943,040 bytes)
- Maximum storage read/write: 1 MiB (1,048,576 bytes)

Local checks:

```bash
node scripts/ci/check-contract-budget.js
MAX_WASM_SIZE_KB=300 MAX_CPU_INSTRUCTIONS=120000000 node scripts/ci/check-contract-budget.js --dir contracts
```

These checks must remain in place; passing the nine-hash integrity gate does
not imply compliance with any of the limits above.
