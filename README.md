# 언제 만나?

친구들이 각자 되는 날짜를 달력에 누르면, 모두 되는 날을 한눈에 보여주는 페이지예요.

- 링크 끝의 **모임 코드**(`#abcd...`)를 아는 사람만 그 모임을 볼 수 있어요.
- 입력한 내용은 Firebase(Firestore)에 저장되고, 친구들 화면에 바로 반영돼요.

## 처음 설정하기

### 1. Firebase 저장소 만들기
1. https://console.firebase.google.com 에 구글 계정으로 들어가요.
2. **프로젝트 만들기** → 이름은 아무거나(예: `meetup`) → Google 애널리틱스는 꺼도 돼요.
3. 왼쪽 메뉴 **빌드 → Firestore Database → 데이터베이스 만들기**
   - 위치: `asia-northeast3 (서울)`
   - **프로덕션 모드**로 시작
4. Firestore 화면 위쪽 **규칙(Rules)** 탭 → 이 저장소의 `firestore.rules` 내용을 통째로 붙여넣고 **게시**.

### 2. 설정값 넣기
1. Firebase 왼쪽 위 ⚙️ **프로젝트 설정** → 아래쪽 **내 앱** → `</>` (웹) 아이콘 → 앱 이름 입력 → 등록
2. 화면에 나오는 `firebaseConfig = { ... }` 안의 값을 `firebase-config.js`에 붙여넣어요.
   (이 값들은 공개돼도 괜찮아요. 실제 보호는 1-4의 규칙이 해요.)

### 3. GitHub Pages 켜기
저장소 **Settings → Pages → Branch: `main` / `(root)` → Save**.
1~2분 뒤 `https://<아이디>.github.io/<저장소이름>/` 에서 열려요.

### 4. 사용하기
사이트에서 **모임 만들기** → 친구 이름 추가 → **링크 복사** → 카톡으로 공유!
