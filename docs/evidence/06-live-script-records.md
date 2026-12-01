# 요청·응답 기록 (프로그램 수집)

- 대상: https://assignment8-webauthn-passkey.vercel.app
- 수집 시각(UTC): 2026-12-01T01:19:45.284Z
- 방법: `scripts/collect-evidence.js`. 실제 기기가 아니라 시험용 소프트웨어 인증기(`test/authenticator.js`)가 서명했다.
- 계정 `demo-a`, `demo-b` 와 자료는 모두 지어낸 시험용이다.
- 세션 값은 `(가림: 세션 이름)` 으로 바꿔 적었다. 같은 이름은 같은 값이다.

## 1. 로그인하지 않은 직접 요청은 거절

**로그인 안 한 방문자**
```
GET /api/me
응답 401: {"error":"unauthorized","message":"패스키로 로그인해야 합니다."}
```

**로그인 안 한 방문자**
```
GET /api/private/items
응답 401: {"error":"unauthorized","message":"패스키로 로그인해야 합니다."}
```

**로그인 안 한 방문자**
```
GET /api/passkeys
응답 401: {"error":"unauthorized","message":"패스키로 로그인해야 합니다."}
```

**로그인 안 한 방문자** — 다른 사이트에서 보낸 것처럼 한 요청
```
POST /api/login/options
Origin: https://example.com
요청: {}
응답 403: {"error":"bad_origin","message":"허용하지 않는 출처의 요청입니다."}
```

> 확인: 비공개 요청 401, 다른 출처 요청 403

## 2. 등록: 챌린지는 매번 다르고, 취소하면 저장하지 않으며, 개인키를 보내지 않는다

**demo-a** — 첫 번째 등록 시도
```
POST /api/register/options
요청: {"username":"demo-a","passkeyName":"시험 열쇠 1"}
응답 200: {"flowId":"i06eYN_I7K0D-FUbUj3t_irsi6of0f8G","options":{"challenge":"fP6SS_8XFCnYeiG0qpIr2BxUS5bwspKEo5W-XHgFsRg","rp":{"name":"조정진 포트폴리오","id":"assignment8-webauthn-passkey.vercel.app"},"user":{"id":"iFy3Iox9MrfTxlf_uqtVumD_3ccasvN_VL5wyWBqkp0","name":"demo-a","displayName":"demo-a"},"pubKeyCredParams":[{"alg":-48,"type":"public-key"},{"alg":-8,"type":"public-key"},{"alg":-7,"type":"public-key"},{"alg":-257,"type":"public-key"}],"timeout":60000,"attestation":"none","excludeCredentials":[],"authenticatorSelection":{"residentKey":"required","userVerification":"required","requireResidentKey":true},"extensions":{"credProps":true},"hints":[]}}
```

**demo-a** — 취소
```
POST /api/register/cancel
요청: {"flowId":"i06eYN_I7K0D-FUbUj3t_irsi6of0f8G"}
응답 200: {"ok":true}
```

**demo-a** — 취소한 챌린지로 등록 시도
```
POST /api/register/verify
요청: {"flowId":"i06eYN_I7K0D-FUbUj3t_irsi6of0f8G","response":{"id":"Zd6_K2UB35Jx31FJAOH9Zx6Em-RRTmDcfXWqYa11E9k","rawId":"Zd6_K2UB35Jx31FJAOH9Zx6Em-RRTmDcfXWqYa11E9k","type":"public-key","clientExtensionResults":{},"response":{"clientDataJSON":"eyJ0eXBlIjoid2ViYXV0aG4uY3JlYXRlIiwiY2hhbGxlbmdlIjoiZlA2U1NfOFhGQ25ZZWlHMHFwSXIyQnhVUzVid3NwS0VvNVctWEhnRnNSZyIsIm9yaWdpbiI6Imh0dHBzOi8vYXNzaWdubWVudDgtd2ViYXV0aG4tcGFzc2tleS52ZXJjZWwuYXBwIiwiY3Jvc3NPcmlnaW4iOmZhbHNlfQ","attestationObject":"o2NmbXRkbm9uZWdhdHRTdG10oGhhdXRoRGF0YVik7wwdmlzgRnh41KZQqHdhhloBUXceBpSdliBoAWhROkhFAAAAAAAAAAAAAAAAAAAAAAAAAAAAIGXevytlAd-Scd9RSQDh_WcehJvkUU5g3H11qmGtdRPZpQECAyYgASFYICuHKg-ZST68pd8axRWmZFukdUIrGaa6KLr9d8oNwe30IlggRC8sGhUcAaPz58a2NJDUm9AoKXSa_PL6H4bnvnHcsyU","transports":["internal"]}}}
응답 400: {"error":"challenge_invalid","message":"챌린지가 없거나, 만료됐거나, 이미 사용됐습니다."}
```

**demo-a** — 두 번째 등록 시도
```
POST /api/register/options
요청: {"username":"demo-a","passkeyName":"시험 열쇠 1"}
응답 200: {"flowId":"65kvJtu1XYN911ZrJAvEysdSmZpuzr1R","options":{"challenge":"P70ZF33gRkD7wObefA4JZGXmYM_oBaPpC5dMnr1Rib8","rp":{"name":"조정진 포트폴리오","id":"assignment8-webauthn-passkey.vercel.app"},"user":{"id":"Zkhd-74KBPIVtj6fskNVHQfEuyfiqBFq54P1M3d42iM","name":"demo-a","displayName":"demo-a"},"pubKeyCredParams":[{"alg":-48,"type":"public-key"},{"alg":-8,"type":"public-key"},{"alg":-7,"type":"public-key"},{"alg":-257,"type":"public-key"}],"timeout":60000,"attestation":"none","excludeCredentials":[],"authenticatorSelection":{"residentKey":"required","userVerification":"required","requireResidentKey":true},"extensions":{"credProps":true},"hints":[]}}
```

**demo-a** — 등록 성공
```
POST /api/register/verify
요청: {"flowId":"65kvJtu1XYN911ZrJAvEysdSmZpuzr1R","response":{"id":"Zd6_K2UB35Jx31FJAOH9Zx6Em-RRTmDcfXWqYa11E9k","rawId":"Zd6_K2UB35Jx31FJAOH9Zx6Em-RRTmDcfXWqYa11E9k","type":"public-key","clientExtensionResults":{},"response":{"clientDataJSON":"eyJ0eXBlIjoid2ViYXV0aG4uY3JlYXRlIiwiY2hhbGxlbmdlIjoiUDcwWkYzM2dSa0Q3d09iZWZBNEpaR1htWU1fb0JhUHBDNWRNbnIxUmliOCIsIm9yaWdpbiI6Imh0dHBzOi8vYXNzaWdubWVudDgtd2ViYXV0aG4tcGFzc2tleS52ZXJjZWwuYXBwIiwiY3Jvc3NPcmlnaW4iOmZhbHNlfQ","attestationObject":"o2NmbXRkbm9uZWdhdHRTdG10oGhhdXRoRGF0YVik7wwdmlzgRnh41KZQqHdhhloBUXceBpSdliBoAWhROkhFAAAAAAAAAAAAAAAAAAAAAAAAAAAAIGXevytlAd-Scd9RSQDh_WcehJvkUU5g3H11qmGtdRPZpQECAyYgASFYICuHKg-ZST68pd8axRWmZFukdUIrGaa6KLr9d8oNwe30IlggRC8sGhUcAaPz58a2NJDUm9AoKXSa_PL6H4bnvnHcsyU","transports":["internal"]}}}
응답 201: {"ok":true,"username":"demo-a"}
Set-Cookie: __Host-session=(가림: demo-a 세션 1); Path=/; HttpOnly; SameSite=Lax; Max-Age=3600; Secure
```

**로그인 안 한 방문자** — 같은 등록 요청을 다시 보냄
```
POST /api/register/verify
요청: {"flowId":"65kvJtu1XYN911ZrJAvEysdSmZpuzr1R","response":{"id":"Zd6_K2UB35Jx31FJAOH9Zx6Em-RRTmDcfXWqYa11E9k","rawId":"Zd6_K2UB35Jx31FJAOH9Zx6Em-RRTmDcfXWqYa11E9k","type":"public-key","clientExtensionResults":{},"response":{"clientDataJSON":"eyJ0eXBlIjoid2ViYXV0aG4uY3JlYXRlIiwiY2hhbGxlbmdlIjoiUDcwWkYzM2dSa0Q3d09iZWZBNEpaR1htWU1fb0JhUHBDNWRNbnIxUmliOCIsIm9yaWdpbiI6Imh0dHBzOi8vYXNzaWdubWVudDgtd2ViYXV0aG4tcGFzc2tleS52ZXJjZWwuYXBwIiwiY3Jvc3NPcmlnaW4iOmZhbHNlfQ","attestationObject":"o2NmbXRkbm9uZWdhdHRTdG10oGhhdXRoRGF0YVik7wwdmlzgRnh41KZQqHdhhloBUXceBpSdliBoAWhROkhFAAAAAAAAAAAAAAAAAAAAAAAAAAAAIGXevytlAd-Scd9RSQDh_WcehJvkUU5g3H11qmGtdRPZpQECAyYgASFYICuHKg-ZST68pd8axRWmZFukdUIrGaa6KLr9d8oNwe30IlggRC8sGhUcAaPz58a2NJDUm9AoKXSa_PL6H4bnvnHcsyU","transports":["internal"]}}}
응답 400: {"error":"challenge_invalid","message":"챌린지가 없거나, 만료됐거나, 이미 사용됐습니다."}
```

> 확인: 두 챌린지가 서로 다름. 취소하거나 이미 쓴 챌린지는 400. 등록 요청에는 clientDataJSON, attestationObject(공개키), transports 만 있고 개인키는 없음

**demo-b** — demo-b 가입
```
POST /api/register/options
요청: {"username":"demo-b","passkeyName":"시험 열쇠 B"}
응답 200: {"flowId":"ynQUshMiAPHOYkxWTz3JhOCt6t9PriOj","options":{"challenge":"3fnNs9ohHO7D_4COntgefHS__t-RihMhxSzsOfUg1xw","rp":{"name":"조정진 포트폴리오","id":"assignment8-webauthn-passkey.vercel.app"},"user":{"id":"vfQcyw-wiX14I9-66yp2TF7itExYFtdzPDXITvoIpXY","name":"demo-b","displayName":"demo-b"},"pubKeyCredParams":[{"alg":-48,"type":"public-key"},{"alg":-8,"type":"public-key"},{"alg":-7,"type":"public-key"},{"alg":-257,"type":"public-key"}],"timeout":60000,"attestation":"none","excludeCredentials":[],"authenticatorSelection":{"residentKey":"required","userVerification":"required","requireResidentKey":true},"extensions":{"credProps":true},"hints":[]}}
```

**demo-b** — demo-b 등록 성공
```
POST /api/register/verify
요청: {"flowId":"ynQUshMiAPHOYkxWTz3JhOCt6t9PriOj","response":{"id":"GxBjQbmv3tend0BC28gDzn4hmaCZKP8EiiHNy-_RMHU","rawId":"GxBjQbmv3tend0BC28gDzn4hmaCZKP8EiiHNy-_RMHU","type":"public-key","clientExtensionResults":{},"response":{"clientDataJSON":"eyJ0eXBlIjoid2ViYXV0aG4uY3JlYXRlIiwiY2hhbGxlbmdlIjoiM2ZuTnM5b2hITzdEXzRDT250Z2VmSFNfX3QtUmloTWh4U3pzT2ZVZzF4dyIsIm9yaWdpbiI6Imh0dHBzOi8vYXNzaWdubWVudDgtd2ViYXV0aG4tcGFzc2tleS52ZXJjZWwuYXBwIiwiY3Jvc3NPcmlnaW4iOmZhbHNlfQ","attestationObject":"o2NmbXRkbm9uZWdhdHRTdG10oGhhdXRoRGF0YVik7wwdmlzgRnh41KZQqHdhhloBUXceBpSdliBoAWhROkhFAAAAAAAAAAAAAAAAAAAAAAAAAAAAIBsQY0G5r97Xp3dAQtvIA85-IZmgmSj_BIohzcvv0TB1pQECAyYgASFYIIyUGFR6PqFFb9GJ6Kg9c3d0WYowDcjMyIjVdeRxok5wIlggeEWxlMfOb1-sCohL2PInY5CAFBVVIkSpkA3Umo8CLWg","transports":["internal"]}}}
응답 201: {"ok":true,"username":"demo-b"}
Set-Cookie: __Host-session=(가림: demo-b 세션 1); Path=/; HttpOnly; SameSite=Lax; Max-Age=3600; Secure
```

## 3. 두 계정에 서로 다른 비공개 자료 넣기

**demo-a**
```
POST /api/private/items
Cookie: __Host-session=(가림: demo-a 세션 1)
요청: {"title":"[가상] A의 독서 메모","body":"가상의 책 3권을 읽을 계획"}
응답 201: {"id":"784c49ef-56bd-4fb1-aff1-1ed1d5ed0f77"}
```

**demo-a**
```
POST /api/private/items
Cookie: __Host-session=(가림: demo-a 세션 1)
요청: {"title":"[가상] A의 장보기","body":"가상의 목록: 사과, 우유"}
응답 201: {"id":"f545fbdc-32bb-475f-849b-3e891a7318a9"}
```

**demo-a**
```
POST /api/private/items
Cookie: __Host-session=(가림: demo-a 세션 1)
요청: {"title":"[가상] A의 운동 기록","body":"가상의 기록: 걷기 30분"}
응답 201: {"id":"d937fed3-2f8c-4455-bccc-6787e26baf5b"}
```

**demo-b**
```
POST /api/private/items
Cookie: __Host-session=(가림: demo-b 세션 1)
요청: {"title":"[가상] B의 영화 목록","body":"가상의 영화 2편"}
응답 201: {"id":"a2249d5e-63aa-4408-8304-5a7aa2f471d6"}
```

**demo-b**
```
POST /api/private/items
Cookie: __Host-session=(가림: demo-b 세션 1)
요청: {"title":"[가상] B의 화분 관리","body":"가상의 일정: 주 2회 물 주기"}
응답 201: {"id":"24625b35-ca89-44fa-9e83-8377eeb61f7f"}
```

## 4. 서로의 자료에 접근하면 거절 (양방향), 상대 자료 수는 그대로

**demo-a**
```
GET /api/me
Cookie: __Host-session=(가림: demo-a 세션 1)
응답 200: {"userId":"0a22152c-1456-4cd9-8dac-579559abc67a","username":"demo-a","currentPasskeyId":"Zd6_K2UB35Jx31FJAOH9Zx6Em-RRTmDcfXWqYa11E9k"}
```

**demo-b**
```
GET /api/me
Cookie: __Host-session=(가림: demo-b 세션 1)
응답 200: {"userId":"752ccf05-aa5e-4265-902b-e9c711cffbb8","username":"demo-b","currentPasskeyId":"GxBjQbmv3tend0BC28gDzn4hmaCZKP8EiiHNy-_RMHU"}
```

**demo-b** — 접근 시도 전 상대 자료
```
GET /api/private/items
Cookie: __Host-session=(가림: demo-b 세션 1)
응답 200: {"owner":"demo-b","count":2,"items":[{"id":"a2249d5e-63aa-4408-8304-5a7aa2f471d6","title":"[가상] B의 영화 목록","body":"가상의 영화 2편","created_at":"2026-12-01T01:19:47.795Z"},{"id":"24625b35-ca89-44fa-9e83-8377eeb61f7f","title":"[가상] B의 화분 관리","body":"가상의 일정: 주 2회 물 주기","created_at":"2026-12-01T01:19:48.029Z"}]}
```

**demo-a** — demo-b 자료 읽기 시도
```
GET /api/private/items/a2249d5e-63aa-4408-8304-5a7aa2f471d6
Cookie: __Host-session=(가림: demo-a 세션 1)
응답 403: {"error":"forbidden","message":"이 자료에 접근할 권한이 없습니다."}
```

**demo-a** — demo-b 목록 읽기 시도
```
GET /api/private/users/752ccf05-aa5e-4265-902b-e9c711cffbb8/items
Cookie: __Host-session=(가림: demo-a 세션 1)
응답 403: {"error":"forbidden","message":"이 자료에 접근할 권한이 없습니다."}
```

**demo-a** — demo-b 자료 삭제 시도
```
DELETE /api/private/items/a2249d5e-63aa-4408-8304-5a7aa2f471d6
Cookie: __Host-session=(가림: demo-a 세션 1)
응답 403: {"error":"forbidden","message":"이 자료에 접근할 권한이 없습니다."}
```

**demo-b**
```
GET /api/passkeys
Cookie: __Host-session=(가림: demo-b 세션 1)
응답 200: {"passkeys":[{"id":"GxBjQbmv3tend0BC28gDzn4hmaCZKP8EiiHNy-_RMHU","name":"시험 열쇠 B","publicKey":"pQECAyYgASFYIIyUGFR6PqFFb9GJ6Kg9c3d0WYowDcjMyIjVdeRxok5wIlggeEWxlMfOb1-sCohL2PInY5CAFBVVIkSpkA3Umo8CLWg","deviceType":"singleDevice","backedUp":false,"transports":["internal"],"createdAt":"2026-12-01T01:19:46.923Z","lastUsedAt":null,"current":true}]}
```

**demo-a** — demo-b 패스키 삭제 시도
```
DELETE /api/passkeys/GxBjQbmv3tend0BC28gDzn4hmaCZKP8EiiHNy-_RMHU
Cookie: __Host-session=(가림: demo-a 세션 1)
응답 403: {"error":"forbidden","message":"이 자료에 접근할 권한이 없습니다."}
```

**demo-a** — 주소에 상대 계정을 적어 요청
```
GET /api/private/items?userId=752ccf05-aa5e-4265-902b-e9c711cffbb8&user=demo-b
Cookie: __Host-session=(가림: demo-a 세션 1)
응답 200: {"owner":"demo-a","count":3,"items":[{"id":"784c49ef-56bd-4fb1-aff1-1ed1d5ed0f77","title":"[가상] A의 독서 메모","body":"가상의 책 3권을 읽을 계획","created_at":"2026-12-01T01:19:47.150Z"},{"id":"f545fbdc-32bb-475f-849b-3e891a7318a9","title":"[가상] A의 장보기","body":"가상의 목록: 사과, 우유","created_at":"2026-12-01T01:19:47.368Z"},{"id":"d937fed3-2f8c-4455-bccc-6787e26baf5b","title":"[가상] A의 운동 기록","body":"가상의 기록: 걷기 30분","created_at":"2026-12-01T01:19:47.580Z"}]}
```

**demo-b** — 접근 시도 후 상대 자료
```
GET /api/private/items
Cookie: __Host-session=(가림: demo-b 세션 1)
응답 200: {"owner":"demo-b","count":2,"items":[{"id":"a2249d5e-63aa-4408-8304-5a7aa2f471d6","title":"[가상] B의 영화 목록","body":"가상의 영화 2편","created_at":"2026-12-01T01:19:47.795Z"},{"id":"24625b35-ca89-44fa-9e83-8377eeb61f7f","title":"[가상] B의 화분 관리","body":"가상의 일정: 주 2회 물 주기","created_at":"2026-12-01T01:19:48.029Z"}]}
```

> 확인: demo-a → demo-b: 읽기·목록·삭제·패스키 삭제 모두 403, 상대 계정을 적어도 내 자료만, demo-b 자료 수 2 → 2

**demo-a** — 접근 시도 전 상대 자료
```
GET /api/private/items
Cookie: __Host-session=(가림: demo-a 세션 1)
응답 200: {"owner":"demo-a","count":3,"items":[{"id":"784c49ef-56bd-4fb1-aff1-1ed1d5ed0f77","title":"[가상] A의 독서 메모","body":"가상의 책 3권을 읽을 계획","created_at":"2026-12-01T01:19:47.150Z"},{"id":"f545fbdc-32bb-475f-849b-3e891a7318a9","title":"[가상] A의 장보기","body":"가상의 목록: 사과, 우유","created_at":"2026-12-01T01:19:47.368Z"},{"id":"d937fed3-2f8c-4455-bccc-6787e26baf5b","title":"[가상] A의 운동 기록","body":"가상의 기록: 걷기 30분","created_at":"2026-12-01T01:19:47.580Z"}]}
```

**demo-b** — demo-a 자료 읽기 시도
```
GET /api/private/items/784c49ef-56bd-4fb1-aff1-1ed1d5ed0f77
Cookie: __Host-session=(가림: demo-b 세션 1)
응답 403: {"error":"forbidden","message":"이 자료에 접근할 권한이 없습니다."}
```

**demo-b** — demo-a 목록 읽기 시도
```
GET /api/private/users/0a22152c-1456-4cd9-8dac-579559abc67a/items
Cookie: __Host-session=(가림: demo-b 세션 1)
응답 403: {"error":"forbidden","message":"이 자료에 접근할 권한이 없습니다."}
```

**demo-b** — demo-a 자료 삭제 시도
```
DELETE /api/private/items/784c49ef-56bd-4fb1-aff1-1ed1d5ed0f77
Cookie: __Host-session=(가림: demo-b 세션 1)
응답 403: {"error":"forbidden","message":"이 자료에 접근할 권한이 없습니다."}
```

**demo-a**
```
GET /api/passkeys
Cookie: __Host-session=(가림: demo-a 세션 1)
응답 200: {"passkeys":[{"id":"Zd6_K2UB35Jx31FJAOH9Zx6Em-RRTmDcfXWqYa11E9k","name":"시험 열쇠 1","publicKey":"pQECAyYgASFYICuHKg-ZST68pd8axRWmZFukdUIrGaa6KLr9d8oNwe30IlggRC8sGhUcAaPz58a2NJDUm9AoKXSa_PL6H4bnvnHcsyU","deviceType":"singleDevice","backedUp":false,"transports":["internal"],"createdAt":"2026-12-01T01:19:46.231Z","lastUsedAt":null,"current":true}]}
```

**demo-b** — demo-a 패스키 삭제 시도
```
DELETE /api/passkeys/Zd6_K2UB35Jx31FJAOH9Zx6Em-RRTmDcfXWqYa11E9k
Cookie: __Host-session=(가림: demo-b 세션 1)
응답 403: {"error":"forbidden","message":"이 자료에 접근할 권한이 없습니다."}
```

**demo-b** — 주소에 상대 계정을 적어 요청
```
GET /api/private/items?userId=0a22152c-1456-4cd9-8dac-579559abc67a&user=demo-a
Cookie: __Host-session=(가림: demo-b 세션 1)
응답 200: {"owner":"demo-b","count":2,"items":[{"id":"a2249d5e-63aa-4408-8304-5a7aa2f471d6","title":"[가상] B의 영화 목록","body":"가상의 영화 2편","created_at":"2026-12-01T01:19:47.795Z"},{"id":"24625b35-ca89-44fa-9e83-8377eeb61f7f","title":"[가상] B의 화분 관리","body":"가상의 일정: 주 2회 물 주기","created_at":"2026-12-01T01:19:48.029Z"}]}
```

**demo-a** — 접근 시도 후 상대 자료
```
GET /api/private/items
Cookie: __Host-session=(가림: demo-a 세션 1)
응답 200: {"owner":"demo-a","count":3,"items":[{"id":"784c49ef-56bd-4fb1-aff1-1ed1d5ed0f77","title":"[가상] A의 독서 메모","body":"가상의 책 3권을 읽을 계획","created_at":"2026-12-01T01:19:47.150Z"},{"id":"f545fbdc-32bb-475f-849b-3e891a7318a9","title":"[가상] A의 장보기","body":"가상의 목록: 사과, 우유","created_at":"2026-12-01T01:19:47.368Z"},{"id":"d937fed3-2f8c-4455-bccc-6787e26baf5b","title":"[가상] A의 운동 기록","body":"가상의 기록: 걷기 30분","created_at":"2026-12-01T01:19:47.580Z"}]}
```

> 확인: demo-b → demo-a: 읽기·목록·삭제·패스키 삭제 모두 403, 상대 계정을 적어도 내 자료만, demo-a 자료 수 3 → 3

## 5. 로그아웃하면 같은 세션 값은 거절

이 앱은 토큰이 아니라 **서버 세션**을 쓴다. 쿠키에는 무작위 값만 있고 서버 DB 에는 그 해시와 만료 시각을 둔다.

**demo-a** — 로그아웃 전
```
GET /api/me
Cookie: __Host-session=(가림: demo-a 세션 1)
응답 200: {"userId":"0a22152c-1456-4cd9-8dac-579559abc67a","username":"demo-a","currentPasskeyId":"Zd6_K2UB35Jx31FJAOH9Zx6Em-RRTmDcfXWqYa11E9k"}
```

**demo-a**
```
POST /api/logout
Cookie: __Host-session=(가림: demo-a 세션 1)
요청: {}
응답 200: {"ok":true}
Set-Cookie: __Host-session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0; Secure
```

**demo-a** — 로그아웃 후 같은 값으로 요청
```
GET /api/me
Cookie: __Host-session=(가림: demo-a 세션 1)
응답 401: {"error":"unauthorized","message":"패스키로 로그인해야 합니다."}
```

> 확인: 같은 세션 값이 로그아웃 전 200, 후 401

## 6. 로그인: 성공과 실패, 챌린지 재사용

**demo-a** — 정상 로그인 (챌린지 발급)
```
POST /api/login/options
요청: {}
응답 200: {"flowId":"8m8pDdn4gRC__QPqDuMm6db1DO0A1hXI","options":{"rpId":"assignment8-webauthn-passkey.vercel.app","challenge":"0GHwW39CjPa_BqaBo-VH5oCNO6wrm2QhbYv0WYcZ7T4","timeout":60000,"userVerification":"required"}}
```

**demo-a** — 정상 로그인 (서명 확인)
```
POST /api/login/verify
요청: {"flowId":"8m8pDdn4gRC__QPqDuMm6db1DO0A1hXI","response":{"id":"Zd6_K2UB35Jx31FJAOH9Zx6Em-RRTmDcfXWqYa11E9k","rawId":"Zd6_K2UB35Jx31FJAOH9Zx6Em-RRTmDcfXWqYa11E9k","type":"public-key","clientExtensionResults":{},"response":{"clientDataJSON":"eyJ0eXBlIjoid2ViYXV0aG4uZ2V0IiwiY2hhbGxlbmdlIjoiMEdId1czOUNqUGFfQnFhQm8tVkg1b0NOTzZ3cm0yUWhiWXYwV1ljWjdUNCIsIm9yaWdpbiI6Imh0dHBzOi8vYXNzaWdubWVudDgtd2ViYXV0aG4tcGFzc2tleS52ZXJjZWwuYXBwIiwiY3Jvc3NPcmlnaW4iOmZhbHNlfQ","authenticatorData":"7wwdmlzgRnh41KZQqHdhhloBUXceBpSdliBoAWhROkgFAAAAAA","signature":"MEYCIQCieQ9kJGT_32WD3TbeT_p-UrS9ab5WhVwgvparZbLRoAIhAPqVIrend4LaIi_0jnjth4IpL3BiCNa1maba6H3FELv2","userHandle":"Zkhd-74KBPIVtj6fskNVHQfEuyfiqBFq54P1M3d42iM"}}}
응답 200: {"ok":true,"username":"demo-a"}
Set-Cookie: __Host-session=(가림: demo-a 세션 2); Path=/; HttpOnly; SameSite=Lax; Max-Age=3600; Secure
```

**로그인 안 한 방문자** — 성공했던 요청을 그대로 다시 보냄
```
POST /api/login/verify
요청: {"flowId":"8m8pDdn4gRC__QPqDuMm6db1DO0A1hXI","response":{"id":"Zd6_K2UB35Jx31FJAOH9Zx6Em-RRTmDcfXWqYa11E9k","rawId":"Zd6_K2UB35Jx31FJAOH9Zx6Em-RRTmDcfXWqYa11E9k","type":"public-key","clientExtensionResults":{},"response":{"clientDataJSON":"eyJ0eXBlIjoid2ViYXV0aG4uZ2V0IiwiY2hhbGxlbmdlIjoiMEdId1czOUNqUGFfQnFhQm8tVkg1b0NOTzZ3cm0yUWhiWXYwV1ljWjdUNCIsIm9yaWdpbiI6Imh0dHBzOi8vYXNzaWdubWVudDgtd2ViYXV0aG4tcGFzc2tleS52ZXJjZWwuYXBwIiwiY3Jvc3NPcmlnaW4iOmZhbHNlfQ","authenticatorData":"7wwdmlzgRnh41KZQqHdhhloBUXceBpSdliBoAWhROkgFAAAAAA","signature":"MEYCIQCieQ9kJGT_32WD3TbeT_p-UrS9ab5WhVwgvparZbLRoAIhAPqVIrend4LaIi_0jnjth4IpL3BiCNa1maba6H3FELv2","userHandle":"Zkhd-74KBPIVtj6fskNVHQfEuyfiqBFq54P1M3d42iM"}}}
응답 400: {"error":"challenge_invalid","message":"챌린지가 없거나, 만료됐거나, 이미 사용됐습니다."}
```

**demo-a (위조 시도)** — 서명 1비트를 바꾼 로그인 (챌린지 발급)
```
POST /api/login/options
요청: {}
응답 200: {"flowId":"aYuKzJHyohvwLD3zTflDCKhnt-Znq294","options":{"rpId":"assignment8-webauthn-passkey.vercel.app","challenge":"FFI9pELZGFvQWtmkkv73x9IJs9LlqgW5pPT3e2jxvJ4","timeout":60000,"userVerification":"required"}}
```

**demo-a (위조 시도)** — 서명 1비트를 바꾼 로그인 (서명 확인)
```
POST /api/login/verify
요청: {"flowId":"aYuKzJHyohvwLD3zTflDCKhnt-Znq294","response":{"id":"Zd6_K2UB35Jx31FJAOH9Zx6Em-RRTmDcfXWqYa11E9k","rawId":"Zd6_K2UB35Jx31FJAOH9Zx6Em-RRTmDcfXWqYa11E9k","type":"public-key","clientExtensionResults":{},"response":{"clientDataJSON":"eyJ0eXBlIjoid2ViYXV0aG4uZ2V0IiwiY2hhbGxlbmdlIjoiRkZJOXBFTFpHRnZRV3Rta2t2NzN4OUlKczlMbHFnVzVwUFQzZTJqeHZKNCIsIm9yaWdpbiI6Imh0dHBzOi8vYXNzaWdubWVudDgtd2ViYXV0aG4tcGFzc2tleS52ZXJjZWwuYXBwIiwiY3Jvc3NPcmlnaW4iOmZhbHNlfQ","authenticatorData":"7wwdmlzgRnh41KZQqHdhhloBUXceBpSdliBoAWhROkgFAAAAAA","signature":"MEQCIGG_Hj2TZYvAvRT5SStRj38_kO6qaFy6wqdzgBKK-2CvAiA3yjb0_4IUimT3GFGFNQBYp2S4CbufGKYo-zq0DqhT4w","userHandle":"Zkhd-74KBPIVtj6fskNVHQfEuyfiqBFq54P1M3d42iM"}}}
응답 401: {"error":"login_failed","message":"패스키를 확인하지 못했습니다."}
```

> 확인: 정상 200, 재사용 400, 잘못된 서명 401, 챌린지는 매번 다름

## 7. 패스키 두 개, 하나 삭제 후 확인, 마지막 하나는 삭제 불가

**demo-a**
```
POST /api/passkeys/options
Cookie: __Host-session=(가림: demo-a 세션 2)
요청: {"passkeyName":"시험 열쇠 2"}
응답 200: {"flowId":"ym15KER6s049UnpX4UOi-kXoydJ5VbuU","options":{"challenge":"p094YxWpC-A6kv1uCz-o8FDPWZnphXemFyYdeaMgSPI","rp":{"name":"조정진 포트폴리오","id":"assignment8-webauthn-passkey.vercel.app"},"user":{"id":"Zkhd-74KBPIVtj6fskNVHQfEuyfiqBFq54P1M3d42iM","name":"demo-a","displayName":"demo-a"},"pubKeyCredParams":[{"alg":-48,"type":"public-key"},{"alg":-8,"type":"public-key"},{"alg":-7,"type":"public-key"},{"alg":-257,"type":"public-key"}],"timeout":60000,"attestation":"none","excludeCredentials":[{"id":"Zd6_K2UB35Jx31FJAOH9Zx6Em-RRTmDcfXWqYa11E9k","transports":["internal"],"type":"public-key"}],"authenticatorSelection":{"residentKey":"required","userVerification":"required","requireResidentKey":true},"extensions":{"credProps":true},"hints":[]}}
```

**demo-a**
```
POST /api/passkeys/verify
Cookie: __Host-session=(가림: demo-a 세션 2)
요청: {"flowId":"ym15KER6s049UnpX4UOi-kXoydJ5VbuU","response":{"id":"bL5CmJGdFIW7pHHi9SiEXJmYuK0qzwdzl5sGr-u98Ik","rawId":"bL5CmJGdFIW7pHHi9SiEXJmYuK0qzwdzl5sGr-u98Ik","type":"public-key","clientExtensionResults":{},"response":{"clientDataJSON":"eyJ0eXBlIjoid2ViYXV0aG4uY3JlYXRlIiwiY2hhbGxlbmdlIjoicDA5NFl4V3BDLUE2a3YxdUN6LW84RkRQV1pucGhYZW1GeVlkZWFNZ1NQSSIsIm9yaWdpbiI6Imh0dHBzOi8vYXNzaWdubWVudDgtd2ViYXV0aG4tcGFzc2tleS52ZXJjZWwuYXBwIiwiY3Jvc3NPcmlnaW4iOmZhbHNlfQ","attestationObject":"o2NmbXRkbm9uZWdhdHRTdG10oGhhdXRoRGF0YVik7wwdmlzgRnh41KZQqHdhhloBUXceBpSdliBoAWhROkhFAAAAAAAAAAAAAAAAAAAAAAAAAAAAIGy-QpiRnRSFu6Rx4vUohFyZmLitKs8Hc5ebBq_rvfCJpQECAyYgASFYIEdaVgw29rWSakoLUS8IR_jKEjRL2evK4Hu40nsEnhLiIlggJdhYLpc-h513pRSZj39CkPa07Z4vYxb1et1Ije6XIAw","transports":["internal"]}}}
응답 201: {"ok":true}
```

**demo-a** — 목록 (2개)
```
GET /api/passkeys
Cookie: __Host-session=(가림: demo-a 세션 2)
응답 200: {"passkeys":[{"id":"Zd6_K2UB35Jx31FJAOH9Zx6Em-RRTmDcfXWqYa11E9k","name":"시험 열쇠 1","publicKey":"pQECAyYgASFYICuHKg-ZST68pd8axRWmZFukdUIrGaa6KLr9d8oNwe30IlggRC8sGhUcAaPz58a2NJDUm9AoKXSa_PL6H4bnvnHcsyU","deviceType":"singleDevice","backedUp":false,"transports":["internal"],"createdAt":"2026-12-01T01:19:46.231Z","lastUsedAt":"2026-12-01T01:19:53.079Z","current":true},{"id":"bL5CmJGdFIW7pHHi9SiEXJmYuK0qzwdzl5sGr-u98Ik","name":"시험 열쇠 2","publicKey":"pQECAyYgASFYIEdaVgw29rWSakoLUS8IR_jKEjRL2evK4Hu40nsEnhLiIlggJdhYLpc-h513pRSZj39CkPa07Z4vYxb1et1Ije6XIAw","deviceType":"singleDevice","backedUp":false,"transports":["internal"],"createdAt":"2026-12-01T01:19:54.214Z","lastUsedAt":null,"current":false}]}
```

**demo-a** — 시험 열쇠 1 삭제
```
DELETE /api/passkeys/Zd6_K2UB35Jx31FJAOH9Zx6Em-RRTmDcfXWqYa11E9k
Cookie: __Host-session=(가림: demo-a 세션 2)
응답 200: {"ok":true,"signedOut":true}
```

**demo-a** — 삭제한 열쇠로 로그인 (챌린지 발급)
```
POST /api/login/options
요청: {}
응답 200: {"flowId":"XEQeHAy5f27lTlPMtKlqx3hQCi7czKUF","options":{"rpId":"assignment8-webauthn-passkey.vercel.app","challenge":"9ECab1A512bx2G7vvBWseZj3YCk5LtkWdDSIcPl1uy0","timeout":60000,"userVerification":"required"}}
```

**demo-a** — 삭제한 열쇠로 로그인 (서명 확인)
```
POST /api/login/verify
요청: {"flowId":"XEQeHAy5f27lTlPMtKlqx3hQCi7czKUF","response":{"id":"Zd6_K2UB35Jx31FJAOH9Zx6Em-RRTmDcfXWqYa11E9k","rawId":"Zd6_K2UB35Jx31FJAOH9Zx6Em-RRTmDcfXWqYa11E9k","type":"public-key","clientExtensionResults":{},"response":{"clientDataJSON":"eyJ0eXBlIjoid2ViYXV0aG4uZ2V0IiwiY2hhbGxlbmdlIjoiOUVDYWIxQTUxMmJ4Mkc3dnZCV3NlWmozWUNrNUx0a1dkRFNJY1BsMXV5MCIsIm9yaWdpbiI6Imh0dHBzOi8vYXNzaWdubWVudDgtd2ViYXV0aG4tcGFzc2tleS52ZXJjZWwuYXBwIiwiY3Jvc3NPcmlnaW4iOmZhbHNlfQ","authenticatorData":"7wwdmlzgRnh41KZQqHdhhloBUXceBpSdliBoAWhROkgFAAAAAA","signature":"MEYCIQD8cjgweDpeWphuBZzC_dOp4U5OUjz5xQFBktCse809WAIhAPMW_k14gMsIDXIN3R3S1ImAUpU0UKshepwrUHxakLGd","userHandle":"Zkhd-74KBPIVtj6fskNVHQfEuyfiqBFq54P1M3d42iM"}}}
응답 401: {"error":"login_failed","message":"패스키를 확인하지 못했습니다."}
```

**demo-a** — 남은 열쇠로 로그인 (챌린지 발급)
```
POST /api/login/options
요청: {}
응답 200: {"flowId":"M6BNTXw_h34DuzAVifQLZhvOrX0fscLU","options":{"rpId":"assignment8-webauthn-passkey.vercel.app","challenge":"FkX468li-k57D8SA44IvO_Y89wbPTjJsVNQthyNPNu8","timeout":60000,"userVerification":"required"}}
```

**demo-a** — 남은 열쇠로 로그인 (서명 확인)
```
POST /api/login/verify
요청: {"flowId":"M6BNTXw_h34DuzAVifQLZhvOrX0fscLU","response":{"id":"bL5CmJGdFIW7pHHi9SiEXJmYuK0qzwdzl5sGr-u98Ik","rawId":"bL5CmJGdFIW7pHHi9SiEXJmYuK0qzwdzl5sGr-u98Ik","type":"public-key","clientExtensionResults":{},"response":{"clientDataJSON":"eyJ0eXBlIjoid2ViYXV0aG4uZ2V0IiwiY2hhbGxlbmdlIjoiRmtYNDY4bGktazU3RDhTQTQ0SXZPX1k4OXdiUFRqSnNWTlF0aHlOUE51OCIsIm9yaWdpbiI6Imh0dHBzOi8vYXNzaWdubWVudDgtd2ViYXV0aG4tcGFzc2tleS52ZXJjZWwuYXBwIiwiY3Jvc3NPcmlnaW4iOmZhbHNlfQ","authenticatorData":"7wwdmlzgRnh41KZQqHdhhloBUXceBpSdliBoAWhROkgFAAAAAA","signature":"MEYCIQD2I6YZugWu3VsHAiLdbNpgJ4tLIgWSyVWDMxrsX0kaYQIhALr-6xuU_rwocngAW7af9Gk4DbLcMU80019Rw7q-VfcP","userHandle":"Zkhd-74KBPIVtj6fskNVHQfEuyfiqBFq54P1M3d42iM"}}}
응답 200: {"ok":true,"username":"demo-a"}
Set-Cookie: __Host-session=(가림: demo-a 세션 3); Path=/; HttpOnly; SameSite=Lax; Max-Age=3600; Secure
```

**demo-a** — 마지막 열쇠 삭제 시도
```
DELETE /api/passkeys/bL5CmJGdFIW7pHHi9SiEXJmYuK0qzwdzl5sGr-u98Ik
Cookie: __Host-session=(가림: demo-a 세션 3)
응답 409: {"error":"last_passkey","message":"마지막 패스키는 삭제할 수 없습니다. 다른 패스키를 먼저 등록해 주세요."}
```

**demo-a** — 목록 (1개)
```
GET /api/passkeys
Cookie: __Host-session=(가림: demo-a 세션 3)
응답 200: {"passkeys":[{"id":"bL5CmJGdFIW7pHHi9SiEXJmYuK0qzwdzl5sGr-u98Ik","name":"시험 열쇠 2","publicKey":"pQECAyYgASFYIEdaVgw29rWSakoLUS8IR_jKEjRL2evK4Hu40nsEnhLiIlggJdhYLpc-h513pRSZj39CkPa07Z4vYxb1et1Ije6XIAw","deviceType":"singleDevice","backedUp":false,"transports":["internal"],"createdAt":"2026-12-01T01:19:54.214Z","lastUsedAt":"2026-12-01T01:19:55.545Z","current":true}]}
```

> 확인: 삭제한 열쇠 401, 남은 열쇠 200, 마지막 열쇠 삭제 409

**demo-a** — 마무리
```
POST /api/logout
Cookie: __Host-session=(가림: demo-a 세션 3)
요청: {}
응답 200: {"ok":true}
Set-Cookie: __Host-session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0; Secure
```

**demo-b** — 마무리
```
POST /api/logout
Cookie: __Host-session=(가림: demo-b 세션 1)
요청: {}
응답 200: {"ok":true}
Set-Cookie: __Host-session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0; Secure
```

## 결과

모든 확인 항목이 기대한 응답과 일치했다.
