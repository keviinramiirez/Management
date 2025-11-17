import { useDispatch, useSelector } from 'react-redux';
import { formatBytes } from '../utils/formatters';
import { buildStableId } from '../utils/treeHelpers'
import { setSelectedForRag } from '../store/slices/neoSlice';
import { FileStructure } from '@/types/neo4j';
import {
    Box,
    Stack,
    Typography,
    Checkbox,
    FormControlLabel,
    Chip,
} from '@mui/material';
import FolderOpenIcon from '@mui/icons-material/FolderOpen';
import InsertDriveFileIcon from '@mui/icons-material/InsertDriveFile';

const DirectoryNodeStructure = ({ node, level = 0, isSelectableForUpload = false }: {
    node: FileStructure, level?: number, isSelectableForUpload?: boolean
}) => {
    if (!node) return null;
    const { selectedForRag, ragStatuses, uploadStatus } = useSelector((state: any) => state.neo);
    const dispatch = useDispatch();

    const isDirectory = node.type === 'directory';
    const Icon = isDirectory ? FolderOpenIcon : InsertDriveFileIcon;
    const children = node.children || [];
    const bytes = node.size

    // data for selectable functionality
    const machineId = localStorage.getItem('machineId') || '';
    const stableId = buildStableId(machineId, node);
    const isSelected = selectedForRag[stableId] || false;
    const ragStatus = ragStatuses[stableId] || 'none';

    // Get RAG status badge
    const getRagStatusChip = () => {
        if (ragStatus === 'complete') {
            return (
                <Chip
                    label="RAG"
                    size="small"
                    color="success"
                    variant="filled"
                />
            );
        } else if (ragStatus === 'partial') {
            return (
                <Chip
                    label="RAG Partial"
                    size="small"
                    color="warning"
                    variant="filled"
                />
            );
        } else if (ragStatus === 'none') {
            // No chip for "none" – a checkbox will be shown instead
            return null;
        } else {
            return (
                <Chip
                    label="RAG Error"
                    size="small"
                    color="default"
                    variant="outlined"
                />
            );
        }
    };

    // Toggle selection for a node (recursive for folders)
    const toggleSelection = (node: FileStructure, machineId: string) => {
        const stableId = buildStableId(machineId, node);
        const isSelected = selectedForRag[stableId] || false;
        const newSelected = !isSelected;

        dispatch(setSelectedForRag({ node, machineId, stableId, newSelected }));
    };

    const uploadTextKey = node.fullPath || node.id;
    const uploadText =
        uploadTextKey && uploadStatus[uploadTextKey]
            ? uploadStatus[uploadTextKey]
            : '';

    return (
        <Box sx={{ ml: level ? 2 : 0, my: 0.5 }}>
            <Stack
                direction="row"
                alignItems="center"
                justifyContent="space-between"
                sx={{ color: 'text.primary' }}
            >
                {/* Left side: icon, name, size */}
                <Stack direction="row" spacing={1} alignItems="center">
                    <Icon
                        fontSize="small"
                        color={isDirectory ? 'primary' : 'action'}
                    />
                    <Typography variant="body2" fontWeight={500}>
                        {node.name}
                    </Typography>
                    {typeof bytes === 'number' && (
                        <Typography variant="caption" color="text.secondary">
                            ({formatBytes(bytes)})
                        </Typography>
                    )}
                </Stack>

                {/* Right side: selection + RAG / upload info */}
                {isSelectableForUpload && (
                    <Stack direction="row" spacing={1} alignItems="center">
                        {isDirectory && (
                            <>
                                <FormControlLabel
                                    sx={{ m: 0 }}
                                    control={
                                        <Checkbox
                                            size="small"
                                            checked={isSelected}
                                            onChange={() => toggleSelection(node, machineId)}
                                        />
                                    }
                                    label={
                                        <Typography
                                            variant="caption"
                                            color="text.secondary"
                                        >
                                            Select All
                                        </Typography>
                                    }
                                />
                                {uploadText && (
                                    <Typography variant="caption" color="text.secondary">
                                        {uploadText}
                                    </Typography>
                                )}
                            </>
                        )}

                        {!isDirectory && (
                            <>
                                {ragStatus === 'none' ? (
                                    <FormControlLabel
                                        sx={{ m: 0 }}
                                        control={
                                            <Checkbox
                                                size="small"
                                                checked={isSelected}
                                                onChange={() => toggleSelection(node, machineId)}
                                                style={{ padding: 0 }}
                                            />
                                        }
                                        label={
                                            <Typography
                                                variant="caption"
                                                color="text.secondary"
                                            >
                                                Not RAG
                                            </Typography>
                                        }
                                    />
                                ) : (
                                    getRagStatusChip()
                                )}
                            </>
                        )}
                    </Stack>
                )}
            </Stack>

            {/* Children */}
            {children && children.length > 0 && (
                <Box
                    sx={{
                        borderLeft: 1,
                        borderColor: 'divider',
                        ml: 2,
                        pl: 1,
                        mt: 0.5,
                    }}
                >
                    {children.map((child) => (
                        <DirectoryNodeStructure
                            key={child.id}
                            node={child}
                            level={level + 1}
                            isSelectableForUpload={isSelectableForUpload}
                        />
                    ))}
                </Box>
            )}
        </Box>
    );
}

export default DirectoryNodeStructure