import { createSlice } from '@reduxjs/toolkit';
import { buildStableId } from '../../utils/treeHelpers'
import { FileNode, FileStructure } from '@/types/neo4j';

// Get all descendant file IDs (recursive)
const getDescendantFileIds = (node: FileStructure, machineId: string) => {
    const ids = [];
    if (node.type === 'file') {
        ids.push(buildStableId(machineId, node));
    }
    if (node.children) {
        node.children.forEach((child: FileStructure) => {
            ids.push(...getDescendantFileIds(child, machineId));
        });
    }
    return ids;
};

const initialState = {
    neo4jDirectoryStructure: null,
    isLoadingNeo4jStructure: false,   // isLoadingNeo4jStructure
    selectedForRag: {}, // key: machineId:fullPath -> boolean
    ragStatuses: {},    // key: machineId:fullPath -> 'complete' | 'partial' | 'none'
    uploadStatus: {},   // key: directory id/fullPath -> message
    uploadProgress: { done: 0, total: 0, totalChunks: 0 }, // Upload progress tracking
    error: null,
};

const neoSlice = createSlice({
    name: 'neo',
    initialState,
    reducers: {
        setNeo4jDirectoryStructure: (state, action) => {
            state.neo4jDirectoryStructure = action.payload;
        },
        setSelectedForRag: (state: any, action) => {
            if (Object.keys(action.payload).length > 0) {
                // console.log('action.payload', action.payload)
                const { node, machineId, stableId, newSelected } = action.payload;

                // console.log('\nsetSelectedForRag: node', node)
                // return next;
                if (node.type === 'directory') {
                    // For folders, select/deselect all descendants
                    const descendantIds = getDescendantFileIds(node, machineId);
                    // console.log('descendantIds', descendantIds)
                    descendantIds.forEach(id => {
                        state.selectedForRag[id] = newSelected;
                    });
                    // Also select the folder itself
                    state.selectedForRag[stableId] = newSelected;
                } else {
                    // For files, just toggle
                    state.selectedForRag[stableId] = newSelected;
                }

                // console.log('state.selectedForRag', state.selectedForRag)
                // state.selectedForRag = action.payload;
            }
            else state.selectedForRag = {}
        },
        setRagStatuses: (state: any, action) => {
            const { fileKey, status } = action.payload
            state.ragStatuses[fileKey] = status;
        },
        setUploadStatus: (state, action) => {
            // state.uploadStatus = action.payload;
            const { directoryNode, status } = action.payload;
            const key = directoryNode.fullPath || directoryNode.id;

            state.uploadStatus = {
                ...state.uploadStatus,
                [key]: status,
            };
        },
        setUploadProgress: (state, action) => {
            // state.uploadProgress = action.payload;
            console.log('-payload', action.payload)

            const { done, total, totalChunks } = action.payload;
            state.uploadProgress = {
                ...state.uploadProgress,
                done,
                total,
                totalChunks,
            };
        },
        setLoadingNeo: (state, action) => {
            state.isLoadingNeo4jStructure = action.payload;
        },
        clearNeoResults: (state) => {
            state.selectedForRag = {};
            state.ragStatuses = {};
            state.uploadStatus = {};
            state.uploadProgress = { done: 0, total: 0, totalChunks: 0 };
            state.error = null;
        },
    },
});

export const {
    setNeo4jDirectoryStructure,
    setSelectedForRag,
    setRagStatuses,
    setUploadStatus,
    setUploadProgress,
    setLoadingNeo,
    clearNeoResults,
} = neoSlice.actions;

export default neoSlice.reducer;
