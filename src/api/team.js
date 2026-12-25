import { managementAPI } from './v2'

export const teamAPI = {
  members: () => managementAPI('listPanelMembers'),
  save: (memberId, body) => memberId
    ? managementAPI('updatePanelMember', { path: { memberId }, body })
    : managementAPI('createPanelMember', { body }),
  remove: (memberId, revision) => managementAPI('deletePanelMember', { path: { memberId }, query: { revision } }),
  records: query => managementAPI('listPanelOperationRecords', { query })
}
