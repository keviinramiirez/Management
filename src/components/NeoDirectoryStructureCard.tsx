
import { useEffect, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { buildStableId } from '../utils/treeHelpers'
import DatabaseIcon from '@mui/icons-material/Storage'
import FolderOpenIcon from '@mui/icons-material/FolderOpen'
import FileUploadIcon from '@mui/icons-material/FileUpload';
import { getDirectoryFromNeo4j, uploadFilesBatch, getFileRagStatus } from '../services/neo4jApi';
import { setNeo4jDirectoryStructure, setLoadingNeo, setSelectedForRag, setRagStatuses, setUploadStatus, setUploadProgress } from '../store/slices/neoSlice';
import DirectoryNodeStructure from './DirectoryNodeStructure';
import { FileStructure } from '@/types/neo4j';

import {
    Box,
    Card,
    CardHeader,
    CardContent,
    Typography,
    Button,
    Chip,
    CircularProgress,
    Stack,
} from '@mui/material';
// import StorageIcon from '@mui/icons-material/Storage';
import InsertDriveFileIcon from '@mui/icons-material/InsertDriveFile';
import LoopIcon from '@mui/icons-material/Loop';

const NeoDirectoryStructureCard = ({ scanResults }: {
    scanResults: any
}) => {
    const { neo4jDirectoryStructure, isLoadingNeo4jStructure, selectedForRag, uploadProgress } = useSelector((state: any) => state.neo);
    const dispatch = useDispatch();

    useEffect(() => {
        const fetchNeo4jStructure = async () => {
            if (!scanResults?.data) return;

            try {
                dispatch(setLoadingNeo(true));
                const machineId = localStorage.getItem('machineId');

                if (!machineId) {
                    dispatch(setNeo4jDirectoryStructure(null));
                    return;
                }

                // Get the root directory's fullPath
                // Use fullPath instead of relativePath to ensure each directory is stored independently
                const rootFullPath = scanResults.data.fullPath || '';

                if (!rootFullPath) {
                    dispatch(setNeo4jDirectoryStructure(null));
                    return;
                }

                // Fetch structure from Neo4j using fullPath
                const result = await getDirectoryFromNeo4j(machineId, rootFullPath);


                if (result.found && result.structure) {
                    // console.log('result.structure', result.structure)
                    dispatch(setNeo4jDirectoryStructure(result.structure));

                    // Fetch RAG statuses for all files
                    const fetchRagStatuses = async (node: FileStructure) => {
                        if (node.type === 'file') {
                            const fileKey = `${machineId}:${node.fullPath || node.id}`;
                            try {
                                const status = await getFileRagStatus(machineId, node.fullPath || node.id);
                                dispatch(setRagStatuses({ fileKey: fileKey, status: status.status }))
                            } catch (error) {
                                console.error(`Error fetching RAG status for ${node.fullPath}:`, error);
                                dispatch(setRagStatuses({ fileKey: null, status: 'none' }))
                            }
                        }
                        if (node.children && Array.isArray(node.children)) {
                            for (const child of node.children) {
                                await fetchRagStatuses(child);
                            }
                        }
                    };

                    // Clear existing state
                    dispatch(setRagStatuses({}));
                    dispatch(setSelectedForRag({}));

                    // Fetch RAG statuses for all files
                    await fetchRagStatuses(result.structure);
                }
                else {
                    dispatch(setNeo4jDirectoryStructure(null));
                    dispatch(setRagStatuses({}));
                    dispatch(setSelectedForRag({}));
                }
            } catch (error) {
                console.error('Error fetching Neo4j directory structure:', error);
                dispatch(setNeo4jDirectoryStructure(null));
            } finally {
                dispatch(setLoadingNeo(false));
            }
        };

        fetchNeo4jStructure()
    }, [scanResults?.data?.fullPath]);

    // Get all descendant file IDs (recursive)
    const getDescendantFileIds = (node: FileStructure, machineId: string) => {
        const ids = [];
        if (node.type === 'file') {
            ids.push(buildStableId(machineId, node));
        }
        if (node.children) {
            node.children.forEach(child => {
                ids.push(...getDescendantFileIds(child, machineId));
            });
        }
        return ids;
    };



    const handleUploadDirectory = async (directoryNode: FileStructure) => {
        try {
            const machineId = localStorage.getItem('machineId');
            if (!machineId) {
                dispatch(setUploadStatus({ directoryNode, status: 'Error: Machine ID not found' }));
                return;
            }

            // Build flat list of all selected FILES (expand folders to their file descendants)
            const getSelectedFiles = (node: FileStructure) => {
                const files = [];
                const stableId = buildStableId(machineId, node);

                if (node.type === 'file' && selectedForRag[stableId]) {
                    files.push(node.fullPath || node.id);
                }

                if (node.children) {
                    node.children.forEach(child => {
                        files.push(...getSelectedFiles(child));
                    });
                }

                return files;
            };

            const selectedFiles = getSelectedFiles(directoryNode);
            console.log('selectedFiles', selectedFiles)

            if (selectedFiles.length === 0) {
                dispatch(setUploadStatus({ directoryNode, status: 'No files selected' }));
                return;
            }

            // Initialize progress
            dispatch(setUploadProgress({ done: 0, total: selectedFiles.length, totalChunks: 0 }));
            dispatch(setUploadStatus({ directoryNode, status: 'Uploading...' }));

            // Process files in batches (batch size: 7)
            const BATCH_SIZE = 7;
            let totalChunks = 0;
            let processed = 0;

            for (let i = 0; i < selectedFiles.length; i += BATCH_SIZE) {
                const batch = selectedFiles.slice(i, i + BATCH_SIZE);
                console.log('batch', batch)

                try {
                    const result = await uploadFilesBatch(machineId, batch);
                    console.log('result', result)
                    totalChunks += result.created_chunks || 0;
                    processed += result.processed_files || 0;

                    dispatch(setUploadProgress({
                        done: processed,
                        total: selectedFiles.length,
                        totalChunks: totalChunks
                    }));
                } catch (error) {
                    console.error(`Error processing batch ${i / BATCH_SIZE + 1}:`, error);
                }
            }

            // Update status with total chunks
            dispatch(setUploadStatus({ directoryNode, status: `Uploaded: ${totalChunks} chunks` }));
            dispatch(setUploadProgress({ done: 0, total: 0, totalChunks: 0 }));

            // Refresh Neo4j panel to reflect which files now have RAG
            const rootFullPath = scanResults?.data?.fullPath || '';
            if (rootFullPath) {
                await new Promise(resolve => setTimeout(resolve, 500));
                try {
                    const neo4jResult = await getDirectoryFromNeo4j(machineId, rootFullPath);
                    if (neo4jResult.found && neo4jResult.structure) {
                        dispatch(setNeo4jDirectoryStructure(neo4jResult.structure));

                        // Fetch RAG statuses for all files
                        const fetchRagStatuses = async (node: FileStructure) => {
                            if (node.type === 'file') {
                                const fileKey = `${machineId}:${node.fullPath || node.id}`;
                                try {
                                    const status = await getFileRagStatus(machineId, node.fullPath || node.id);
                                    dispatch(setRagStatuses({ fileKey: fileKey, status: status.status }))
                                } catch (error) {
                                    console.error(`Error fetching RAG status for ${node.fullPath}:`, error);
                                    dispatch(setRagStatuses({ fileKey: 'none', status: 'none' }))
                                }
                            }
                            if (node.children && Array.isArray(node.children)) {
                                for (const child of node.children) {
                                    await fetchRagStatuses(child);
                                }
                            }
                        };

                        await fetchRagStatuses(neo4jResult.structure);
                    }
                } catch (error) {
                    console.error('Error refreshing Neo4j structure:', error);
                }
            }

            // Clear selections after successful upload
            dispatch(setSelectedForRag({}));

        } catch (e: any) {
            dispatch(setUploadStatus({ directoryNode, status: `Error: ${e.response?.data?.detail || e.message}` }));
            dispatch(setUploadProgress({ done: 0, total: 0, totalChunks: 0 }));
        }
    };

    const handleUploadButton = (directoryNode: FileStructure) => {
        if (!directoryNode) return null;

        const machineId = localStorage.getItem('machineId') || '';
        const hasSelectedFiles = getDescendantFileIds(
            directoryNode,
            machineId
        ).some((id) => selectedForRag[id]);

        const isUploading =
            uploadProgress.total > 0 && uploadProgress.done < uploadProgress.total;

        return (
            <Button
                variant="contained"
                size="small"
                startIcon={!isUploading && <InsertDriveFileIcon fontSize="small" />}
                onClick={() => handleUploadDirectory(directoryNode)}
                disabled={!hasSelectedFiles || isUploading}
            >
                {isUploading ? (
                    <Stack direction="row" spacing={1} alignItems="center">
                        <CircularProgress size={16} />
                        <Typography variant="caption">
                            Uploading… {uploadProgress.done}/{uploadProgress.total}
                        </Typography>
                    </Stack>
                ) : (
                    'Upload Documents'
                )}
            </Button>
        )
    }

    {/* Directory Structure from Neo4j */ }
    return (
        <Card sx={{ display: 'flex', flexDirection: 'column' }}>
            <CardHeader
                title={
                    <Stack direction="row" spacing={1} alignItems="center">
                        <Typography variant="subtitle1" fontWeight={600}>
                            Directory Structure (Neo4j)
                        </Typography>
                        <Chip
                            label="NEO4J DB"
                            size="small"
                            color="primary"
                            variant="outlined"
                        />
                        {isLoadingNeo4jStructure && !neo4jDirectoryStructure && (
                            <LoopIcon fontSize="small" />
                        )}
                    </Stack>
                }
                action={handleUploadButton(neo4jDirectoryStructure || null)}
            />
            <CardContent sx={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
                <Box
                    sx={{
                        // maxHeight: 384,
                        overflowY: 'auto',
                        pr: 1,
                    }}
                >
                    {neo4jDirectoryStructure ? (
                        <DirectoryNodeStructure
                            node={neo4jDirectoryStructure}
                            isSelectableForUpload={true}
                        />
                    ) : (
                        <Box
                            sx={{
                                textAlign: 'center',
                                py: 4,
                                color: 'text.secondary',
                            }}
                        >
                            <DatabaseIcon
                                sx={{ fontSize: 48, mb: 1.5, opacity: 0.5 }}
                            />
                            <Typography variant="body2">
                                Directory not found in Neo4j
                            </Typography>
                            <Typography variant="caption" display="block" mt={0.5}>
                                Store the directory to Neo4j to see it here.
                            </Typography>
                        </Box>
                    )}
                </Box>
            </CardContent>
        </Card>
    )
}

export default NeoDirectoryStructureCard;
