/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { ErrorBoundary } from './components/ui/Shared';
import { RoomBoardApp } from './components/simple/RoomBoardApp';

export default function App() {
  return (
    <ErrorBoundary>
      <RoomBoardApp />
    </ErrorBoundary>
  );
}
