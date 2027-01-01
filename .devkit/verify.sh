#!/bin/bash
# Comprobaciones que deben pasar antes de entregar. Sin red ni servicios externos.
set -e
npm test -- --silent &
tests=$!
npm run build &
build=$!
wait $tests
wait $build
# El resto del repo arrastra errores de lint previos: se exige en lo nuevo.
npx eslint src/auth/user-password.*.ts src/auth/dto/set-user-password.dto.ts
